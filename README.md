# BallRight Proxy

A mobile-friendly, text-focused web reader proxy built with Node.js, Express, and Cheerio.

## Run locally

1. Install Node.js 20 or newer.
2. Unzip the project and open a terminal in the project folder.
3. Run:

   ```bash
   npm install
   npm start
   ```

4. Open http://localhost:3000

## Deploy to Render

1. Create a GitHub repository and upload these project files.
2. In Render, choose **New → Web Service** and connect the repository.
3. Use:
   - Build command: `npm install`
   - Start command: `npm start`
4. Deploy. Render will provide the public website URL.

## Important limitations

This is a text-focused reader, not a full browser proxy. It extracts readable text from public HTML pages. It does not run page JavaScript, preserve logins/cookies, support interactive apps, or relay images, video, downloads, or arbitrary files.

The server blocks non-public IP destinations, restricts protocols and ports, follows redirects manually, and limits response size and time. Before operating it as a public service, add rate limiting, abuse monitoring, a privacy policy, and appropriate hosting protections. Do not expose it as an unrestricted high-volume public proxy.
