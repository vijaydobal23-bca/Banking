const app = require("./src/app");
const connectDb = require("./src/config/db");
const seedInitialSetup = require("./src/config/seed");

async function startServer() {
  try {
    await connectDb();
    await seedInitialSetup();

    const port = process.env.PORT || 3000;
    app.listen(port, () => {
      console.log(`Server is running on port ${port}`);
    });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

startServer();
