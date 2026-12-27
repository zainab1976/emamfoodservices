# Backend API Setup

This is a simple Express.js backend for managing orders.

## Installation

1. Navigate to the backend folder:
   ```bash
   cd backend
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Create the local environment file and add your Resend key:
   ```bash
   copy .env.example .env
   ```
   Then set these values in `backend/.env`. Do not commit that file.
   ```
   RESEND_API_KEY=re_your_real_key
   CONTACT_TO_EMAIL=info@emamfoodservices.com
   CONTACT_FROM_EMAIL=Emam Food Distribution <onboarding@resend.dev>
   ```
   `onboarding@resend.dev` is Resend's shared test sender. It can deliver only to the email address on your Resend account. After you verify `emamfoodservices.com`, change the sender to `Emam Food Distribution <noreply@emamfoodservices.com>`. Enquiries are delivered to `info@emamfoodservices.com`.

## Running the Server

### Development Mode
```bash
npm run dev
```

### Production Mode
```bash
npm start
```

The server serves the website and the API together on `http://localhost:3000`.

From the project root you can also run `npm start`.

## API Endpoints

### Health Check
- **GET** `/api/health`
- Returns server status

### Contact form
- **POST** `/api/contact`
- Sends the enquiry through Resend to `CONTACT_TO_EMAIL`
- The customer's email is the Reply-To address
- Success is returned only after Resend accepts the message
- Body:
  ```json
  {
    "name": "Amina Khan",
    "email": "amina@example.com",
    "phone": "(+44) 7769230335",
    "message": "Please send a price list."
  }
  ```

### Submit Order
- **POST** `/api/orders`
- Body:
  ```json
  {
    "customerInfo": {
      "name": "John Doe",
      "phone": "1234567890",
      "email": "john@example.com"
    },
    "items": [
      {
        "name": "Product Name",
        "size": "1kg",
        "quantity": 2
      }
    ],
    "totalItems": 2
  }
  ```

### Get All Orders
- **GET** `/api/orders`
- Returns all orders (add authentication in production)

### Get Single Order
- **GET** `/api/orders/:id`
- Returns order by ID

### Update Order Status
- **PATCH** `/api/orders/:id/status`
- Body:
  ```json
  {
    "status": "confirmed"
  }
  ```

## Deployment on Hostinger

The contact form and the website must be served by this Node app so `/api/contact` is on the same address as the page.

1. In hPanel, open **Websites → Node.js** and create an application with Node.js 18 or newer.
2. Upload the project, or connect the Git repository. Do not upload `backend/.env`.
3. Set the application root to the project folder and the startup file to `backend/server.js`.
4. Run the install command `npm install` inside `backend`.
5. In the Node.js environment settings, add:
   - `RESEND_API_KEY`
   - `CONTACT_TO_EMAIL`
   - `CONTACT_FROM_EMAIL`
   - `NODE_ENV=production`
   - `CORS_ORIGIN=https://your-domain.co.uk,https://www.your-domain.co.uk`
6. Point the domain at this Node.js application.
7. Restart the app and submit the contact form on the live site.

Until `emamfoodservices.com` is verified in Resend, keep `CONTACT_FROM_EMAIL` as `Emam Food Distribution <onboarding@resend.dev>`. Resend will only deliver those test messages to the inbox on your Resend account. After verification, set `CONTACT_FROM_EMAIL` to `Emam Food Distribution <noreply@emamfoodservices.com>` so mail can arrive at `info@emamfoodservices.com`.

## Deployment Options

### Railway
1. Go to [railway.app](https://railway.app)
2. Create new project
3. Connect GitHub repository
4. Deploy automatically

### Render
1. Go to [render.com](https://render.com)
2. Create new Web Service
3. Connect repository
4. Set build command: `cd backend && npm install`
5. Set start command: `cd backend && npm start`

### Heroku
1. Install Heroku CLI
2. `heroku create`
3. `git push heroku main`

## Production Considerations

1. **Database**: Replace in-memory storage with MongoDB, PostgreSQL, or Firebase
2. **Authentication**: Add JWT tokens for admin access
3. **Validation**: Add input validation and sanitization
4. **Error Handling**: Improve error handling and logging
5. **Email Notifications**: Send order confirmation emails
6. **Rate Limiting**: Add rate limiting to prevent abuse

