const form = document.querySelector("#proxy-form");
const input = document.querySelector("#url");
const browse = document.querySelector("#browse");
const statusBox = document.querySelector("#status");
const result = document.querySelector("#result");
const pageTitle = document.querySelector("#page-title");
const pageUrl = document.querySelector("#page-url");
const pageText = document.querySelector("#page-text");
const clearButton = document.querySelector("#clear");

function showStatus(message, isError = false) {
  statusBox.hidden = false;
  statusBox.className = isError ? "status error" : "status";
  statusBox.textContent = message;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  let address = input.value.trim();
  if (!address) return;
  if (!/^https?:\/\//i.test(address)) address = `https://${address}`;
  input.value = address;

  browse.disabled = true;
  browse.textContent = "Loading…";
  result.hidden = true;
  showStatus("Fetching the public page safely…");

  try {
    const response = await fetch(`/api/read?url=${encodeURIComponent(address)}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not load that page.");

    pageTitle.textContent = data.title;
    pageUrl.textContent = data.url;
    pageUrl.href = data.url;
    pageText.textContent = data.text;
    statusBox.hidden = true;
    result.hidden = false;
  } catch (error) {
    showStatus(error.message || "Something went wrong. Please try again.", true);
  } finally {
    browse.disabled = false;
    browse.innerHTML = 'Browse <span aria-hidden="true">→</span>';
  }
});

clearButton.addEventListener("click", () => {
  result.hidden = true;
  statusBox.hidden = true;
  input.value = "";
  input.focus();
});
