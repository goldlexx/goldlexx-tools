# AUDIO — production domain and publishing

## Production target
- Site: https://audio.goldlexx.ru/
- Source repository: goldlexx/image-tools
- Publication repository: goldlexx/audio-tools
- Hosting: GitHub Pages
- DNS: Cloudflare, DNS Only (proxy disabled)
- Build: IMAGE_TOOLS_DIRECTION=audio, root path /, production SEO and offline cache enabled.

## One-time GitHub setup
1. Create a **public** repository named audio-tools under goldlexx. Initialize it with a README so the main branch exists; no license or .gitignore is needed.
2. Add docs/audio/pages.yml from this source repository as .github/workflows/pages.yml in the new repository.
3. In Settings → Pages, select **GitHub Actions** as the deployment source and set the custom domain to audio.goldlexx.ru.
4. Only after saving the custom domain in GitHub, create the Cloudflare DNS record below. GitHub recommends registering the custom domain in repository settings before changing DNS to reduce subdomain-takeover risk.
5. Dispatch the Pages workflow with the full accepted source commit SHA.

## One-time Cloudflare DNS record
Create exactly one record:
- Type: CNAME
- Name: audio
- Target: goldlexx.github.io
- Proxy status: **DNS only** (grey cloud)
- TTL: Auto

Do not change nameservers or existing records. This is a new subdomain only.

## HTTPS
After the first successful Pages deployment, wait for GitHub Pages to issue its TLS certificate and enable **Enforce HTTPS** in Settings → Pages. Keep Cloudflare proxy disabled for this hostname.

## SEO after HTTPS is live
- Verify https://audio.goldlexx.ru/robots.txt and https://audio.goldlexx.ru/sitemap.xml.
- Add the domain property audio.goldlexx.ru to Google Search Console and Yandex Webmaster.
- Submit https://audio.goldlexx.ru/sitemap.xml in both services.
- Run the OpenSEO crawl after publication.
- No analytics tags or third-party trackers are added by default. Audio files remain local; no file upload endpoint is introduced.

## Release contents
The workflow builds the exact source SHA, runs production SEO/offline checks, writes audio.goldlexx.ru to CNAME, records the source commit in build-info.json, and publishes only dist-audio.
