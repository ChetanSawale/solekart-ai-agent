# API Keys Needed — Shoe Store Support AI Agent

> DO NOT paste any key in chat or commit it to GitHub.
> Keep them in `.env` on your own laptop only.
> Same Gemini key from WardWatch can be reused here — one key works for both.

## MUST-HAVE (to go live)

### 1. Google Gemini API Key — the AI brain
- What for: Chat replies, multilingual answers, explaining shoes, comparing shoes, size help
- Where: Google AI Studio — https://aistudio.google.com — Create API key
- Cost: Free tier to start
- .env name: `GEMINI_API_KEY=`
- Status: [ ] Need to get / [ ] Already have (WardWatch key)
- Note: You said on 25 Nov you'd provide this for WardWatch — if you already made one, reuse the SAME key, don't make a second one.

### 2. Twilio — voice calls + WhatsApp
- What for: Customers call a phone number and talk to the AI, plus WhatsApp chat
- Where: Twilio Console — https://console.twilio.com
- You said you have Twilio credits — use that same account
- Need these 3 values:
  - `TWILIO_ACCOUNT_SID=` — from Console Dashboard
  - `TWILIO_AUTH_TOKEN=` — from Console Dashboard (click Show)
  - `TWILIO_PHONE_NUMBER=` — your Twilio number, e.g. +1xxx or +91xxx
- Cost: Uses your existing credits
- Status: [ ] SID [ ] Auth Token [ ] Phone Number

## AUTH — Login / Logout / Google Sign-In / OTP (new, 9 Dec)

### 6. Google OAuth — Google Sign-In (MUST-HAVE for real login)
- What for: "Continue with Google" button
- Where: Google Cloud Console — https://console.cloud.google.com/apis/credentials — Create Credentials > OAuth client ID > Web application
- Redirect URI to add: `http://localhost:3000/api/auth/google/callback` (local) + later your Render URL `/api/auth/google/callback`
- Need:
  - `GOOGLE_CLIENT_ID=`
  - `GOOGLE_CLIENT_SECRET=`
- Cost: Free
- Status: [ ] Client ID [ ] Client Secret
- Note: This is DIFFERENT from the Gemini API key — same Google account, different credential. Don't mix them up.

### 7. SendGrid — Email OTP + Email Verification (MUST-HAVE for OTP)
- What for: Send 6-digit OTP to user's email at signup / login
- Where: SendGrid — https://app.sendgrid.com
- Good news: You ALREADY have this from GoHitch (22 Nov 2026, verified end-to-end). Reuse the SAME key + verified sender `chetansawale29@gmail.com` — don't make a new one unless that key is lost.
- Need:
  - `SENDGRID_API_KEY=` — reuse GoHitch key if you still have it
  - `EMAIL_FROM=chetansawale29@gmail.com` — already verified sender
- Cost: Free tier, 100 emails/day
- Status: [ ] Reuse GoHitch key [ ] Or make new key

### 8. Twilio Verify — SMS OTP (OPTIONAL, only if you want SMS OTP too)
- What for: OTP via SMS instead of / in addition to email
- Where: Twilio Console > Verify > Create Service
- Need: `TWILIO_VERIFY_SERVICE_SID=` — uses your SAME Twilio SID/Auth Token from #2, no new key
- Cost: Uses your Twilio credits
- Status: [ ] Optional — email OTP is enough for MVP

### 9. JWT Secret — NOT an API key, don't go get it
- What for: Signs login sessions
- .env name: `JWT_SECRET=` — just any long random string, the code will generate an example. No account needed.
- Status: [ ] No action needed

## NICE-TO-HAVE (later, not needed for MVP demo)

### 3. OpenAI API Key — backup brain
- What for: Backup if Gemini is down / better English replies
- Where: https://platform.openai.com/api-keys
- Cost: Pay-as-you-go, ~$5 to start
- .env name: `OPENAI_API_KEY=`
- Status: [ ] Optional — skip for now

### 4. ElevenLabs API Key — natural voice
- What for: More human-sounding voice on calls than Twilio default
- Where: https://elevenlabs.io
- Cost: Free tier to start
- .env name: `ELEVENLABS_API_KEY=`
- Status: [ ] Optional — skip for now, Twilio voice is fine for MVP

### 5. MongoDB Atlas — real database (later)
- What for: Store 60 shoes + orders + chats instead of JSON files
- Where: https://cloud.mongodb.com — free M0 cluster
- .env name: `MONGODB_URI=`
- Status: [ ] Optional — JSON files are fine for MVP

## NOT NEEDED

- Unsplash API key — NO. We use direct public Unsplash image URLs for the 60 shoes.
- GitHub token — only when YOU push the code yourself. Fresh token per push, revoke after, same as before. Never put it in .env.

## Checklist to send me
Just tell me when you have them, like:
- Gemini: done
- Twilio SID / Token / Number: done

Don't paste the values. When we test live voice/chat, I'll ask you to put them in `.env` on your laptop, or use the secure entry page.
