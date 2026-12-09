const express = require("express");
const dns = require("node:dns");
const ipaddr = require("ipaddr.js");
const { Agent, fetch } = require("undici");
const cheerio = require("cheerio");

const app = express();
const PORT = process.env.PORT || 3000;
const MAX_BYTES = 1_500_000;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 12_000;

app.disable("x-powered-by");
app.use(express.static("public", { extensions: ["html"] }));

function isPublicAddress(address) {
  try {
    const parsed = ipaddr.process(address);
    return parsed.range() === "unicast";
  } catch {
    return false;
  }
}

async function validateUrl(input) {
  let url;
  try {
    url = new URL(input);
  } catch {
    throw new Error("Enter a valid website URL.");
  }

  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("Only HTTP and HTTPS websites are supported.");
  }
  if (url.username || url.password) {
    throw new Error("URLs containing usernames or passwords are not supported.");
  }
  if (url.port && !["80", "443"].includes(url.port)) {
    throw new Error("Only standard web ports (80 and 443) are supported.");
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    throw new Error("Private and local network addresses are blocked.");
  }

  // Resolve and reject any hostname that points at a non-public address.
  let addresses;
  try {
    addresses = await dns.promises.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new Error("That website name could not be resolved.");
  }
  if (!addresses.length || addresses.some((entry) => !isPublicAddress(entry.address))) {
    throw new Error("Private or non-public network destinations are blocked.");
  }

  return url;
}

// Pin each connection to a freshly validated DNS result to reduce DNS-rebinding risk.
function createSafeDispatcher() {
  const safeLookup = (hostname, options, callback) => {
    dns.lookup(hostname, { all: true, verbatim: true }, (err, addresses) => {
      if (err) return callback(err);
      if (!addresses.length || addresses.some((entry) => !isPublicAddress(entry.address))) {
        return callback(new Error("Blocked non-public network destination."));
      }
      if (options && options.all) return callback(null, addresses);
      callback(null, addresses[0].address, addresses[0].family);
    });
  };
  return new Agent({ connect: { lookup: safeLookup } });
}

async function readLimitedBody(response) {
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES) {
      await reader.cancel();
      throw new Error("That page is too large to display (1.5 MB limit).");
    }
    chunks.push(Buffer.from(value));
  }
  return Buffer.concat(chunks);
}

async function fetchPublicPage(startUrl) {
  let current = startUrl;

  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
    const safeUrl = await validateUrl(current);
    const dispatcher = createSafeDispatcher();

    try {
      const response = await fetch(safeUrl, {
        method: "GET",
        dispatcher,
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: {
          "user-agent": "BallRightProxy/1.0 (text reader)",
          "accept": "text/html,application/xhtml+xml,text/plain;q=0.9"
        }
      });

      if ([301, 302, 303, 307, 308].includes(response.status)) {
        const location = response.headers.get("location");
        await response.body?.cancel();
        if (!location) throw new Error("The website returned an invalid redirect.");
        if (redirects === MAX_REDIRECTS) throw new Error("Too many redirects.");
        current = new URL(location, safeUrl).toString();
        continue;
      }

      if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`The website responded with status ${response.status}.`);
      }

      const contentType = (response.headers.get("content-type") || "").toLowerCase();
      if (
        !contentType.includes("text/html") &&
        !contentType.includes("application/xhtml+xml") &&
        !contentType.includes("text/plain")
      ) {
        await response.body?.cancel();
        throw new Error("For safety, BallRight Proxy currently displays text and HTML pages only.");
      }

      const body = await readLimitedBody(response);
      return { body, contentType, url: safeUrl.toString() };
    } finally {
      await dispatcher.close();
    }
  }

  throw new Error("Unable to load that page.");
}

app.get("/api/read", async (req, res) => {
  try {
    const requestedUrl = String(req.query.url || "");
    if (!requestedUrl || requestedUrl.length > 2048) {
      return res.status(400).json({ error: "Please enter a website address (up to 2,048 characters)." });
    }

    const result = await fetchPublicPage(requestedUrl);
    let title = result.url;
    let text = "";

    if (result.contentType.includes("text/plain")) {
      text = result.body.toString("utf8");
    } else {
      const $ = cheerio.load(result.body.toString("utf8"));
      title = $("title").first().text().trim() || result.url;
      $("script, style, noscript, iframe, svg, canvas, form, nav, footer, header").remove();
      text = $("body").text().replace(/\u00a0/g, " ").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    }

    if (!text) text = "This page did not contain readable text.";
    res.set("Cache-Control", "no-store");
    res.json({ title: title.slice(0, 300), url: result.url, text: text.slice(0, 100000) });
  } catch (error) {
    const message = error.name === "TimeoutError"
      ? "The website took too long to respond. Try again."
      : (error.message || "Unable to load that website.");
    res.status(400).json({ error: message });
  }
});

app.listen(PORT, () => {
  console.log(`BallRight Proxy is running on port ${PORT}`);
});