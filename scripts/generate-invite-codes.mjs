import { createHash, randomBytes } from "node:crypto";

const records = Array.from({ length: 3 }, (_, index) => {
  const code = `JOY-${randomBytes(5).toString("hex").toUpperCase()}-${randomBytes(3).toString("hex").toUpperCase()}`;
  return { id: `tester-${index + 1}`, code, digest: createHash("sha256").update(code).digest("hex") };
});
console.log("请把下面三条明文邀请码分别安全发给测试者，只显示这一次：");
records.forEach((record) => console.log(`${record.id}: ${record.code}`));
console.log("\n写入服务器 .env.production 的摘要配置：");
console.log(`PILOT_INVITE_CODES=${records.map((record) => `${record.id}:${record.digest}`).join(",")}`);
console.log("\n请把明文记录到你的受限测试名单，不要提交到代码仓库。");
