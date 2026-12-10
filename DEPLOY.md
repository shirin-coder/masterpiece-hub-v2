# Deploy Masterpiece Hub to Render (beginner guide)

You will: (1) set up email, (2) check the database, (3) push the code to GitHub, (4) deploy on Render, (5) open it on your phone.

## 1. Email for verification codes (important)
Render's **free plan blocks Gmail/SMTP**, so use Brevo, which sends over HTTPS and has a free plan.
1. Create a free account at brevo.com.
2. Add a sender: *Senders, Domains & Dedicated IPs → Senders → Add a sender*. Use an email you own and click the confirmation link Brevo emails you.
3. Create an API key: *SMTP & API → API Keys → Generate a new API key*. Copy it (starts with `xkeysib-`).
You will paste the key as `BREVO_API_KEY` and the sender address as `MAIL_FROM` in step 4.

## 2. MongoDB Atlas
1. In Atlas open *Network Access → Add IP Address → Allow access from anywhere (0.0.0.0/0)*. Render's free plan has no fixed IP.
2. Your `MONGO_URI` is the same one from your `.env`. If the password has special characters (@ : / ?), URL-encode them.

## 3. Push to GitHub
1. Install Git (git-scm.com) and make a GitHub account.
2. On GitHub: *New repository*, name it `masterpiece-hub`, leave it empty (no README).
3. In a terminal, go INTO the `project` folder (the one that contains `server.js` and `package.json`):
```
git init
git add .
git status
```
Check that `.env` and `node_modules` are NOT in the list (they are ignored). Then:
```
git commit -m "Masterpiece Hub"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/masterpiece-hub.git
git push -u origin main
```
GitHub will ask you to sign in in a browser (or to use a Personal Access Token as the password).

## 4. Create the Render web service
1. Sign up at render.com with GitHub. Click *New + → Web Service* and choose your repository.
2. Settings: Language **Node**, Branch **main**, Build Command `npm install`, Start Command `npm start`, Instance type **Free**.
3. Under *Environment Variables* add:

| Key | Value |
|---|---|
| `MONGO_URI` | your Atlas connection string |
| `NODE_ENV` | `production` |
| `ADMIN_EMAIL` | the email you will register with, to open `/admin.html` |
| `BREVO_API_KEY` | your Brevo key |
| `MAIL_FROM` | the sender address verified in Brevo |

Do not add `PORT`; Render sets it.
4. Click *Create Web Service*. When the log says `Masterpiece running`, open the `https://….onrender.com` link at the top.

## 5. Use it on your phone
Open the Render link in your phone browser, register, and type the code from the email. Share the same link with anyone.

## Good to know
- **Free plan sleeps** after about 15 minutes without visitors; the next visit takes up to a minute to wake. A paid plan keeps it awake.
- **Updating the site:** change files, then `git add .`, `git commit -m "update"`, `git push`. Render redeploys by itself.
- **Demo accounts** are not created in production. To add them temporarily for testing, set `SEED_DEMO=true`, then remove it (their password is public).
- **Never commit `.env`.** If it was ever uploaded, change your MongoDB and email passwords.

## If something fails
- *Database connection error* in the Render logs: the Atlas IP allowlist (step 2) or a wrong `MONGO_URI`.
- *No verification email*: look in the Render logs for `[email]` lines. A 401/403 means the API key or the verified sender is wrong.
- *Can't log in after sign-up*: make sure `NODE_ENV=production` and that you open the `https://` link.
