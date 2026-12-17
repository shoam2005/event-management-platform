
import express from "express";
import dotenv from "dotenv";
import connectDB from "./config/db.js";
import hallRoutes from "./routes/hallRoutes.js";
import errorHandler from "./middleware/errorMiddleware.js"; 

dotenv.config();

const app = express();

app.use(express.json());

app.get("/api/health", (req, res) => {
    res.status(200).json({
        status: "OK",
        message: "server is running",
    });
});

app.use('/api/halls',hallRoutes);

app.use(errorHandler);

const PORT = process.env.PORT || 3000;

const startServer = async () => {
    await connectDB();

    app.listen(PORT, () => {
        console.log(`Server is running on port ${PORT}`);
    });
};

startServer();
