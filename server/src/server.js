import dotenv from "dotenv";
import app from "./app.js";
import { connectDB } from "./config/db.js";
import { initializeClaimIndexes } from "./services/claimService.js";

dotenv.config();

async function startServer() {
  let databaseConnected = false;
  try {
    await connectDB();
    databaseConnected = true;
    await initializeClaimIndexes();

    const port = process.env.PORT || 5000;
    app.listen(port, () => {
      console.log(`FindIt API is running on port ${port}`);
    });
  } catch (error) {
    const message = !databaseConnected
      ? error.message === "MONGODB_URI is not configured"
        ? "MONGODB_URI is not configured. Set it in the server environment."
        : "MongoDB connection failed. Check the configured URI and Atlas network access."
      : "Claim indexes could not be initialized. The API was not started.";
    console.error(message);
    process.exit(1);
  }
}

startServer();
