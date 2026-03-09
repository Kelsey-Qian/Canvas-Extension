# Research Report

## How to create an extension.

### Summary of Work

I researched how to create a Chrome Web Extension, specifically for Canvas. 

### Motivation

Our project will be creating a Chrome Web Extension for Canvas. Learning how to create a basic web extension is the first step for completing this project.

### Time Spent 

~60 minutes reading and writing this report

### Results

From Chrome Extensions[^1] 

1. Create a directory to store your extension files

2. Create `manifest.json`
- This file describes the extensions capabilities and configuartion
- Required keys `"manifest_version"`, `"name"`, `"version"`
- This file can contain action items, link to html pages
    - `"default_icon": icon.png` child of action, is extension icon
- Declare content script

3. Load an unpacked extension (what ours would be)
- Go to Extensions page `chrome://extensions`
- Enable Developer Mode by clicking the toggle switch next to Developer mode
- Click the Load unpacked button and select the extension directory

4. Pin the extension
- For easy access during development, pin under puzzle piece, then pin icon

5. Making changes to the extension
- After any code changes, you must refresh the extension. Go to Extensions page and click the refresh icon next to the on/off toggle.
- Manifest, service worker, content scripts require reload.

6. Structure of an extension project
- Must place the `manifest.json` file in the root directory
- example file structure:
```shell
--- example-extension/
    --- manifest.json
    --- background.js
    --- scripts/
        --- content.js
        --- react.production.min.js
    --- popup/
        --- popup.html
        --- popup.js
        --- popup.css
    --- images/
        --- icon-16.png
        --- icon-32.png
        --- icon-48.png
        --- icon-128.png
```

Examples from Code-With-Ski Repo[^2]:
- Review linked code base for example of structure of extension
- Their `manifest.json` shows an example of connected to Canvas and loading in their own JavaScript content scripts.
    - `"host_permissions":` where you connect to canvas instructure
    - Note: looking into whether we should use general canvas domain (instructure.com) or specific school domain (canvas.wisc.edu), might need to test both


Action Items for Us:
- create extension directory structure (manifest, scripts, content scripts, image, etc)
- create `manifest.json` + fill in
- Create a sample content.js
- Load extension into chrome


### Sources
- Chrome For Developers: Chrome Extensions[^1]
- Code With Ski: Canvas LMS Mods GitHub Repo[^2]

[^1]: https://developer.chrome.com/docs/extensions/get-started
[^2]: https://github.com/Code-with-Ski/Canvas-LMS-Mods


