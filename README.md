# AI Chatbot — Foundation

A starter foundation for the AI-powered chatbot described in the project PDF.

## Stack

- Frontend: Next.js (App Router), React, Tailwind CSS
- Backend: Python, Flask, Flask-SocketIO
- Database: MongoDB via PyMongo
- Authentication: JWT + bcrypt password hashing
- AI: Ollama locally by default (free); optional OpenAI-compatible API endpoint
- Real-time transport: Socket.IO streaming with stop-generation support
- Attachments: image inputs and PDF text extraction
- Private local image generation through optional ComfyUI
- Admin usage analytics

## Requirements

- Python 3.10+
- Node.js 20+
- MongoDB local or MongoDB Atlas
- (Optional) Ollama installed locally for free local AI responses

## 1. Backend setup (Windows PowerShell)

```powershell
cd backend
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `backend/.env`. Set a strong `JWT_SECRET`. Set `MONGO_URI` to your local MongoDB or Atlas connection string.
Set `ADMIN_EMAIL` to the exact email address that should access the admin dashboard.

Start the backend:

```powershell
python run.py
```

Backend: `http://127.0.0.1:5000`

Health check: `http://127.0.0.1:5000/api/health`

## 2. Optional free local AI setup (Ollama)

Install Ollama, then pull a model:

```powershell
ollama pull llama3.2
```

Keep Ollama running. The backend defaults to:
- `AI_PROVIDER=ollama`
- `AI_BASE_URL=http://127.0.0.1:11434/v1`
- `AI_MODEL=llama3.2`

If Ollama is not running, the app returns a clear AI-provider error; authentication and the UI can still be developed.

You can later switch to another low-cost/free-tier OpenAI-compatible provider by setting `AI_PROVIDER=openai_compatible`, `AI_BASE_URL`, `AI_MODEL`, and `AI_API_KEY` in `.env`. Provider pricing and free-tier availability can change; check the provider's current terms.

PDF attachments require the `pypdf` dependency installed from `requirements.txt`. Image attachments are rejected quickly unless `AI_VISION_ENABLED=true` and a vision-capable AI model is configured; the default text-only Ollama model cannot interpret images.

## Optional private image generation

Image generation uses a local ComfyUI server and does not send prompts to a hosted image provider. Install ComfyUI, download a compatible checkpoint, start it on `http://127.0.0.1:8188`, and set `IMAGE_CHECKPOINT` in `backend/.env` to the exact checkpoint filename. The `Image` button uses the current composer text as its prompt.

## Production deployment

The repository includes a Render Blueprint for the Flask API in `render.yaml`. Render supports WebSocket connections; the API uses one threaded Gunicorn worker so Socket.IO can handle live streams. Deploy the frontend separately on Vercel.

1. Push this project to a GitHub repository.
2. Create a MongoDB Atlas database and allow connections from the backend host. Keep the database username and password in the Atlas connection URI.
3. In Render, create a Blueprint from the repository and apply `render.yaml`. Provide `MONGO_URI` and `FRONTEND_ORIGIN`. The Blueprint defaults to Groq's OpenAI-compatible API and `openai/gpt-oss-20b`; create an API key in Groq and enter it as `AI_API_KEY` in Render. Render generates `SECRET_KEY` and `JWT_SECRET`.
4. In Vercel, import the same repository and set the project root to `frontend`. Set `NEXT_PUBLIC_API_URL` to the Render API URL plus `/api`, for example `https://your-api.onrender.com/api`. Keep `NEXT_PUBLIC_AI_VISION_ENABLED=false` unless the deployed model supports image inputs.
5. After Vercel creates the production URL, set Render's `FRONTEND_ORIGIN` to that exact origin, then redeploy the API. Check `https://your-api.onrender.com/api/health`; it should report `database: connected`.

The Groq default is a small hosted model choice for an MVP; its free tier has request and token limits that can change. You can replace `AI_BASE_URL`, `AI_MODEL`, and `AI_API_KEY` in Render with another OpenAI-compatible provider. The local Ollama URL points to the developer's own computer and cannot serve a cloud deployment. Do not put backend secrets in Vercel `NEXT_PUBLIC_*` variables.

The production deployment needs the project connected to your GitHub account and the deployment services configured with your database and AI provider. Keep those credentials in the hosting dashboards rather than committing them to this repository.

## 3. Frontend setup

Open a second terminal:

```powershell
cd frontend
Copy-Item .env.local.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000`.

## 4. First test

1. Start MongoDB.
2. Start Flask.
3. Start Next.js.
4. Register a user from the UI.
5. Sign in and send a chat message. For an AI reply, start Ollama and pull the configured model.

The frontend keeps the signed-in session in browser local storage, so a page refresh restores the session and reloads that user's conversation list. Signing out removes the saved session.

## API routes

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/health` | Backend and database health |
| POST | `/api/auth/register` | Create account |
| POST | `/api/auth/login` | Login and receive JWT |
| GET | `/api/conversations` | List signed-in user's conversations |
| POST | `/api/chat` | Save user message and AI response |
| GET | `/api/conversations/<id>/messages` | Read conversation messages |
| POST | `/api/messages/<id>/feedback` | Save assistant feedback |
| GET | `/api/admin/analytics` | Read admin usage analytics |
| POST | `/api/images/generate` | Generate an image through local ComfyUI |

Protected routes require `Authorization: Bearer <token>`.

## Project structure

```text
ai-chatbot/
├── backend/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── config.py
│   │   ├── extensions.py
│   │   ├── routes/
│   │   ├── services/
│   │   └── utils/
│   ├── .env.example
│   ├── requirements.txt
│   └── run.py
├── frontend/
│   ├── app/
│   ├── components/
│   ├── lib/
│   └── ...
└── README.md
```

## Security notes

- Never commit `.env`, `.env.local`, API keys, database credentials, or JWT secrets.
- Use a unique long random `JWT_SECRET` in every environment.
- Configure MongoDB Atlas network access and database users carefully.
- Before public deployment, configure production CORS origins, HTTPS, secure cookies/token handling, request limits, logging, and provider quotas.
- This foundation is a starting point, not a production security audit.

## Development plan

We will implement and verify features incrementally: authentication, persistent conversations, AI integration, Socket.IO events, personalization, feedback, optional admin analytics, tests, GitHub publication, and deployment.
