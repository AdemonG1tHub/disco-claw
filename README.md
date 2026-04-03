# Disco-Claw AI Discord Chatbox

Disco-Claw is an AI discord bot which can create channels and act them as new chats (like on ChatGPT, Claude, etc...)

## Quick Start
Run your bot in seconds:

**Step 1: Clone the repository**

```bash
git clone https://github.com/AdemonG1tHub/disco-claw.git
cd disco-claw
```

**Step 2: Create a discord bot**

Go to https://discord.com/developers/applications and create an application.

Then:
- Go to "installation" > scroll down "Guild install" > select `application.commands` and `bot` inside the scopes dropdown
- Then under "permissions" add `Manage Channels`, `Send Messages`, `Read Message History`, and `View Channels` (or alternatively just add `Administrator`)


**Step 3: Add your .env file** 
```env
DISCORD_TOKEN = "" // REQUIRED
CLIENT_ID = "" // REQUIRED 
ANTHROPIC_API_KEY = "" // OPTIONAL
OPENAI_API_KEY = "" // OPTIONAL
// Note: You must have at least one API key.
```


readme is not finished yet.