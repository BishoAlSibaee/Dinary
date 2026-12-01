import { listen } from "colyseus";
import { server } from "./app.config";

const port = Number(process.env.PORT ?? 2567);

listen(server, port).catch((err) => {
  console.error("Failed to start Dinari server", err);
  process.exit(1);
});
