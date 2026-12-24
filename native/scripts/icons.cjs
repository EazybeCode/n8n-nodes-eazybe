const { copyFileSync } = require("node:fs");
for (const dir of ["credentials", "nodes/Eazybe"])
  copyFileSync("nodes/Eazybe/eazybe.svg", "dist/" + dir + "/eazybe.svg");

copyFileSync("nodes/Eazybe/eazybe.dark.svg", "dist/nodes/Eazybe/eazybe.dark.svg");
