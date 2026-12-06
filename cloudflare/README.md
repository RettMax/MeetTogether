# MeetTogether iCloud calendar proxy

The GitHub Pages frontend cannot reliably fetch Apple's public iCloud calendar feeds because of browser cross-origin restrictions. This small Cloudflare Worker fetches only public iCloud calendar URLs and returns the ICS content to MeetTogether.

## One-time setup

1. Create a Cloudflare account and enable Workers.
2. In Cloudflare, create an API token with permission to edit Workers.
3. In the GitHub repository settings, add Actions secrets:
   - \`CLOUDFLARE_API_TOKEN\`
   - \`CLOUDFLARE_ACCOUNT_ID\`
4. Run the **Deploy iCloud calendar proxy** workflow from the Actions tab (or push a change under \`cloudflare/\`).
5. Copy the Worker URL shown in the workflow log. It will look like \`https://meettogether-icloud-proxy.<your-subdomain>.workers.dev\`.
6. In GitHub repository Settings → Secrets and variables → Actions → Variables, add \`ICLOUD_PROXY_URL\` with that full URL.
7. Push or rerun the **Deploy MeetTogether** workflow so it generates the frontend configuration.

The Worker does not store calendar contents or iCloud links. It only accepts public iCloud calendar feeds. Public calendar links are readable by anyone who obtains the link; users should only add calendars they are comfortable publishing.
