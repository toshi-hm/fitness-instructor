/**
 * 本番の秘密値を 1Password の 1 アイテムで管理する。
 *   save: .prod.vars の値から 1Password にアイテムを作る（初回だけ）
 *   push: 1Password の値を Cloudflare Worker に反映する
 * 値は他のプロセスから見えるコマンド引数に載せず、標準入力で渡す。
 */
const ITEM = "fitness-instructor";
const WORKER = "fitness-instructor";
const TOKENS = ["APP_TOKEN", "MUSE_TOKEN"];
const OTHERS = [
  "HEALTH_TOKEN",
  "HOUSEKEEPER_API_URL",
  "HOUSEKEEPER_PUBLISHABLE_KEY",
  "HOUSEKEEPER_USER_ID",
  "HOUSEKEEPER_TOKEN",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
];
/** APP_TOKEN はアイテムのパスワード欄に入れる */
const labelOf = (name: string) => (name === "APP_TOKEN" ? "password" : name);

const run = async (command: string[], input = ""): Promise<string> => {
  // Bun は標準入力をソケットで渡すが、op はパイプしか読まないため cat を挟む
  const child = input
    ? Bun.spawn(["sh", "-c", 'cat | "$@"', "sh", ...command], {
        stdin: new Blob([input]),
        stdout: "pipe",
        stderr: "inherit",
      })
    : Bun.spawn(command, { stdin: "ignore", stdout: "pipe", stderr: "inherit" });
  const output = await new Response(child.stdout).text();
  if ((await child.exited) !== 0)
    throw new Error(`${command.slice(0, 4).join(" ")} が失敗しました`);
  return output;
};

const readItem = async (): Promise<Map<string, string>> => {
  const item = JSON.parse(
    await run(["op", "item", "get", ITEM, "--format", "json", "--reveal"]),
  ) as { fields: { label: string; value?: string }[] };
  return new Map(
    [...TOKENS, ...OTHERS].map((name) => [
      name,
      item.fields.find((f) => f.label === labelOf(name))?.value?.trim() ?? "",
    ]),
  );
};

const assertTokens = (values: Map<string, string>) => {
  for (const name of TOKENS) {
    if ((values.get(name) ?? "").length < 32) throw new Error(`${name} は 32 文字以上が必要です`);
  }
};

const save = async () => {
  const items = JSON.parse((await run(["op", "item", "list", "--format", "json"])) || "[]") as {
    title: string;
  }[];
  if (items.some((i) => i.title === ITEM)) {
    throw new Error(`1Password に「${ITEM}」が既にあります。上書きはしません`);
  }
  const lines = (await Bun.file(".prod.vars").text()).split("\n");
  const values = new Map(
    lines
      .filter((l) => l.includes("="))
      .map((l) => {
        const at = l.indexOf("=");
        return [l.slice(0, at).trim(), l.slice(at + 1).trim()];
      }),
  );
  assertTokens(values);
  const template = {
    title: ITEM,
    category: "LOGIN",
    fields: [
      { id: "username", type: "STRING", purpose: "USERNAME", label: "username", value: ITEM },
      {
        id: "password",
        type: "CONCEALED",
        purpose: "PASSWORD",
        label: "password",
        value: values.get("APP_TOKEN"),
      },
      ...["MUSE_TOKEN", ...OTHERS].map((name) => ({
        id: name,
        type: "CONCEALED",
        label: name,
        value: values.get(name) ?? "",
      })),
    ],
  };
  await run(["op", "item", "create", "-"], JSON.stringify(template));
  const saved = await readItem();
  if (TOKENS.some((name) => saved.get(name) !== values.get(name))) {
    throw new Error("保存した値が一致しません。.prod.vars は消さないでください");
  }
  console.info("1Password に保存し、読み戻して一致を確認しました。.prod.vars は消して構いません");
};

const push = async () => {
  const values = await readItem();
  assertTokens(values);
  for (const [name, value] of values) {
    if (!value) {
      console.info(`- ${name}: 未入力のため変更なし`);
      continue;
    }
    await run(
      ["cf", "workers", "secrets", "update", name, "--worker", WORKER, "--type", "secret_text"],
      value,
    );
    console.info(`✓ ${name}`);
  }
};

const command = process.argv[2];
try {
  if (command === "save") await save();
  else if (command === "push") await push();
  else throw new Error("使い方: bun scripts/secrets.ts save | push");
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

export {};
