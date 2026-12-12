# Running Demand Curve Generator on Windows

This guide is for Windows 10 and Windows 11. You don't need any programming knowledge, and you don't need Git.

It takes about 10 minutes the first time. After that, starting the app takes a few seconds.

You only need two things:

1. **Node.js**, a free program that runs the app on your computer.
2. **The app's files**, which you download as a ZIP file.

The app runs on your own computer, in your web browser. It does not need an account, and nothing you draw is sent over the internet.

---

## Step 1: Install Node.js (once)

1. Go to **<https://nodejs.org>**.
2. Click the big download button marked **LTS**. LTS means the stable version.
3. Open the file you downloaded. Its name starts with `node-` and ends with `.msi`; you'll usually find it in your **Downloads** folder.
4. Click **Next** on every screen and accept the license. The standard choices are fine.
   - One screen has a checkbox called **"Automatically install the necessary tools"**. Leave it **unchecked**. The app doesn't need those tools.
5. Click **Install**. If Windows asks *"Do you want to allow this app to make changes to your device?"*, click **Yes**.
6. Click **Finish**.

If you already have Node.js, it needs to be version 20.19 or newer. If you're not sure, just install the LTS version; it replaces the old one.

## Step 2: Download the app (once)

1. Go to **<https://github.com/mscholtens/demand-curve-generator>**.
2. Click the green **Code** button, then **Download ZIP**.
3. Open your **Downloads** folder and find `demand-curve-generator-main.zip`.
4. **Right-click** the ZIP file and choose **Extract All…**, then click **Extract**.
   - Don't skip this. The app won't start from inside a ZIP file, even though Windows lets you open one.
5. You now have a normal folder called `demand-curve-generator-main`. You can move it anywhere you like, for example to your **Documents** folder.

> If someone sent you the app as a ZIP file instead, start at step 4 with that file.

## Step 3: Start the app

1. Open the `demand-curve-generator-main` folder. If you see another folder with the same name inside it, open that one too.
2. Double-click **`start-windows`** (or **`start-windows.bat`**).
3. If a blue window says **"Windows protected your PC"**, click **More info**, then **Run anyway**. Windows shows this for any file downloaded from the internet.
4. A black window opens.
   - **The first time only**, it downloads the parts the app needs. This takes one or two minutes, needs an internet connection and shows a lot of text. That's normal.
   - Then your web browser opens with the app.

**Keep the black window open while you use the app.** It's the program that runs the app. When you're done, close the black window. Closing the browser tab alone doesn't stop the app.

Next time, just double-click `start-windows` again. It starts in a few seconds and doesn't need the internet.

---

## Good to know

- **Your work is saved automatically** in your browser, on this computer. It's there again the next time you start the app, as long as you use the **same browser**.
- **To keep a graph**, use the **⤓ PNG** or **⤓ SVG** buttons at the top of the app. PNG is a normal picture for Word or PowerPoint. SVG stays sharp at any size.
- **The address of the app** is <http://localhost:5173>. While the black window is open, you can type this address into the browser yourself, for example if you closed the tab.
- **Undo** a mistake with **Ctrl+Z** or the **↶ Undo** button.

## Getting a newer version

1. Download the ZIP again, as in step 2, and extract it.
2. Start the app from the new folder. The first start downloads the needed parts again, which takes a minute.
3. You can delete the old folder. Your saved work is kept, because it's stored in the browser and not in the folder.

## If something goes wrong

**The black window says "Node.js is not installed"**
Do step 1, then **restart your computer** and try again. Windows sometimes only finds a newly installed program after a restart.

**The black window flashes and disappears right away**
You're probably starting the app from inside the ZIP file. Do step 2.4: right-click the ZIP, choose **Extract All…**, and start the app from the extracted folder.

**The browser doesn't open by itself**
Open your browser and go to <http://localhost:5173>. If the black window shows a different address (for example `http://localhost:5174/`), use that one instead.
The number changes when the app is already running in another black window. Close the extra window to get the usual address back.

**My saved work is gone**
Check that you're using the same browser as before, and the same address (<http://localhost:5173>). Each browser, and each address, keeps its own saved work.

**The first start fails with errors about downloading ("npm ERR!", "ETIMEDOUT", "network")**
Check your internet connection and double-click `start-windows` again. On a work or school network, a firewall may block the download. Try once from a home network; after the first start, no internet is needed.

**It fails with errors mentioning "binding", "native" or "linux"**
The folder probably contains a `node_modules` folder copied from another computer. Delete the `node_modules` folder inside the app's folder and double-click `start-windows` again.

**I'd rather type commands myself**
Open the app's folder, click the address bar at the top of the window, type `cmd` and press Enter. In the black window that opens, type `npm install` (only the first time), then `npm run dev`, and open <http://localhost:5173>.
