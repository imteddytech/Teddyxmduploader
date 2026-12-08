# TEDDY ZIP MERGER

A browser-based GitHub ZIP uploader by Teddy Tech. It extracts ZIP archives locally and commits selected files and folders directly to a GitHub repository using a Personal Access Token (PAT). The ZIP archive itself is not uploaded.

## Run locally
Open `index.html` in a modern browser, or serve this folder with any static web server. Internet access is required for the GitHub API and JSZip CDN.

## GitHub token
Create a fine-grained Personal Access Token for the target repository:
- Repository access: select the repositories you intend to update.
- Repository permissions: **Contents — Read and write**.
- Metadata — Read-only (provided automatically).

Paste the token into the app. It is kept in JavaScript memory for the current page only. It is not stored in localStorage, cookies, a backend, or the repository. Disconnect by closing/reloading the tab.

## Workflow
1. Connect using your GitHub PAT.
2. Select a repository and branch.
3. Upload one or more ZIP archives.
4. Review the extracted files and select what to publish.
5. Choose how to handle paths already present in GitHub: skip, replace, or rename incoming files.
6. Publish. The app creates Git blobs, a tree and a commit through the Git Database REST API.

A single common top-level wrapper directory such as `project-main/` is removed when enabled. Git does not track empty directories, so only files are committed.

## Important limitations
- This is a static, client-side application. There is no server-side token storage.
- Do not use a classic token with broad permissions if a fine-grained token will work.
- Anyone who can access your browser tab while the token is entered may be able to use it. Use a trusted device and revoke the token when no longer needed.
- GitHub has file-size and API rate limits. GitHub does not support individual files larger than 100 MB; large batches may take time. Blob uploads use a small three-worker pool. If GitHub returns a primary or secondary rate-limit response, the uploader pauses for 60 seconds with a visible countdown, then retries automatically.
- The recursive Git tree endpoint can truncate very large repositories, which can make the existing-path preview incomplete.
- Concurrent pushes to the same branch can cause a non-fast-forward update failure. Review the branch and retry.
- The app commits selected files; it does not delete remote files that are absent from an uploaded ZIP.
- ZIP files are processed in browser memory. Very large archives may exceed device memory, especially on mobile.
- For production use, host this static folder over HTTPS. Never publish your PAT in source code or environment variables embedded in frontend JavaScript.

## Files
- `index.html` — page structure
- `styles.css` — futuristic dark navy styling
- `app.js` — ZIP extraction, selection, conflict handling and GitHub API integration

## Hosting platform shortcuts

After connecting GitHub and selecting a repository and branch, the deployment panel provides buttons for Heroku, Vercel, Railway, and Render. These buttons open the providers' official deployment/import flows; they do not deploy automatically or store hosting credentials. The user must sign in, connect GitHub if prompted, review settings/environment variables, and confirm deployment on the provider.

- Heroku: opens the Deploy flow with the selected repository and branch as the template. Heroku Button deployments require a valid `app.json` in the repository root. Private repositories require the deploying Heroku account to be linked to GitHub and authorized for that repository.
- Vercel: opens the new-project import flow with the selected GitHub repository and branch.
- Railway: opens Railway's New Project page. Select “Deploy from GitHub Repo” and then choose the repository after connecting GitHub; Railway does not use a supported repository-prefill URL in this shortcut.
- Render: opens the Deploy flow with the selected repository/branch URL.

The ZIP MERGER must first publish extracted files to GitHub if those staged changes are to be included in a hosting deployment. The provider buttons only deploy code already present in the selected GitHub repository.
