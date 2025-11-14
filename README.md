# Intelligent Tutor

Intelligent Tutor is a full-stack learning companion that combines a React front end with a Node/Express API and MySQL so learners can chat with an adaptive AI tutor, store personalized preferences, and revisit past conversations. The backend can call either OpenAI or Google Gemini models, and prompt templates are persisted so you can fine tune the tutor's behavior for each learner profile.

## Features
- Email + password authentication with JWT-protected endpoints
- Profile management for preferred language, topic, learning style, and level
- AI chat endpoint that supports OpenAI or Gemini with structured responses and soft failover
- Conversation history and prompt template storage in MySQL (auto-migrated on boot)
- React interface with onboarding, chat window, profile form, and error boundaries

## Repository structure
- `frontend/` Create React App UI (components for auth, chat, profile, services for API calls)
- `backend/` Express server (`controllers/`, `routes/`, `utils/`, `db/`) plus prompt/data seeds
- `backend/utils/llm.js` Abstraction over OpenAI + Gemini clients with structured output helpers

## Prerequisites
- Node.js 18+ and npm
- MySQL 8 (or compatible) instance the server can reach
- OpenAI API key and/or Google Gemini API key
- A `.env` file in `backend/` (not committed) with the required secrets and DB connection info

### Backend environment variables
Create `backend/.env` with values similar to:

```
PORT=5000
MYSQL_HOST=127.0.0.1
MYSQL_PORT=3306
MYSQL_USER=root
MYSQL_PASSWORD=your_password
MYSQL_DATABASE=intelligent_tutor
JWT_SECRET=replace_me
JWT_EXPIRES_IN=7d
OPENAI_API_KEY=sk-...
GEMINI_API_KEY=...
GEMINI_MODEL=gemini-2.5-flash
LLM_PROVIDER=openai
LLM_STRUCTURED_TEMPERATURE=0.2
LLM_STRUCTURED_MAX_TOKENS=1200
LLM_SOFT_FALLBACK=1
```

The server automatically creates/updates the schema (users, profiles, conversations, messages, prompt_templates) and seeds default prompt templates the first time it connects.

## Backend setup
1. `cd backend`
2. `npm install`
3. Ensure MySQL is running and the `.env` file is in place
4. `npm run dev` (or `npm start` to run without nodemon)

The API listens on `PORT` (defaults to `5000`). Routes are namespaced under `/api`, for example `/api/auth/login` and `/api/tutor`.

## Frontend setup
1. Open a second terminal and `cd frontend`
2. `npm install`
3. `npm start` to run the React dev server on `http://localhost:3000`

The front end expects the backend at `http://localhost:5000`. To target another domain/port, update the `BASE_URL` constants inside `frontend/src/services/*.js` (e.g., `auth.js` and `api.js`).

## Key API endpoints
| Method | Endpoint | Description |
| --- | --- | --- |
| POST | `/api/auth/register` | Create a user with optional profile preferences |
| POST | `/api/auth/login` | Authenticate and receive a JWT |
| GET/PUT | `/api/profile` | Fetch or upsert the active learner profile |
| GET/POST | `/api/templates` | List or import prompt templates used by the tutor |
| GET | `/api/conversations` | List past conversations for the signed-in user |
| POST | `/api/chat` or `/api/tutor` | Send a message to the intelligent tutor and receive a response |

(See `backend/routes/*.js` for the full surface area, error handling, and middleware.)

## Testing & building
- `npm test` inside `frontend/` runs CRA tests via Jest/react-testing-library
- `npm run build` inside `frontend/` produces a production-ready bundle
- Backend integration tests are not included, but you can call the REST API with tools such as Thunder Client, Postman, or curl

## Troubleshooting
- **Database fails to connect:** verify MySQL credentials/host and that the user has rights to create tables.
- **LLM provider errors:** make sure the correct API key is set and `LLM_PROVIDER` matches (`openai` or `gemini`).
- **CORS issues:** the backend already enables CORS for dev; if deploying, set specific origins in `backend/server.js`.
- **Frontend cannot reach API:** confirm the backend is on port 5000 or update the service `BASE_URL` constants.
