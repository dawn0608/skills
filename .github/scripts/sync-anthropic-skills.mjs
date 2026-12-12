import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const lockFile = path.join(root, ".github", "upstream-anthropic.json");
const provenanceFile = path.join(root, ".provenance.json");
const repo = "https://github.com/anthropics/skills.git";
const repoDisplay = "https://github.com/anthropics/skills";
const skills = ["docx", "pdf", "pptx", "xlsx", "skill-creator"];

const args = process.argv.slice(2);
const check = args.includes("--check");
const refIdx = args.indexOf("--ref");
const recorded = () => JSON.parse(fs.readFileSync(lockFile, "utf8"));
const ref =
  refIdx >= 0 ? args[refIdx + 1] : check ? recorded().commit : "main";

if (ref !== "main" && !/^[a-f0-9]{40}$/.test(ref)) {
  throw new Error("请指定完整的 40 位上游提交 SHA，或省略 --ref 以同步 main。");
}

function inventory(baseDir, names) {
  const result = {};
  for (const name of names) {
    const dir = path.join(baseDir, name);
    if (!fs.existsSync(dir)) {
      throw new Error("缺少技能目录：" + name);
    }
    const walk = (current) => {
      for (const entry of fs.readdirSync(current).sort()) {
        if (entry === ".DS_Store" || entry === "__pycache__") continue;
        const file = path.join(current, entry);
        const st = fs.lstatSync(file);
        if (st.isDirectory()) walk(file);
        else if (st.isFile()) {
          const rel = path.relative(baseDir, file).split(path.sep).join("/");
          result[rel] = createHash("sha256")
            .update(fs.readFileSync(file))
            .digest("hex");
        } else {
          throw new Error("技能副本包含非普通文件：" + file);
        }
      }
    };
    walk(dir);
  }
  return result;
}

function expectedProvenance(existing) {
  const next = { ...existing };
  for (const name of skills) {
    next[`${name}/SKILL.md`] = {
      origin: "third-party",
      repository: repoDisplay,
    };
  }
  return next;
}

function checkProvenanceCompleteness(records) {
  for (const entry of fs.readdirSync(root)) {
    if (entry.startsWith(".")) continue;
    const full = path.join(root, entry);
    if (!fs.statSync(full).isDirectory()) continue;
    const skillMd = path.join(full, "SKILL.md");
    if (!fs.existsSync(skillMd)) continue;
    const key = `${entry}/SKILL.md`;
    if (!Object.hasOwn(records, key)) {
      throw new Error(".provenance.json 缺少技能记录：" + key);
    }
  }
  for (const key of Object.keys(records)) {
    if (!fs.existsSync(path.join(root, key))) {
      throw new Error(".provenance.json 包含不存在的文件：" + key);
    }
  }
}

const temp = fs.mkdtempSync(path.join(os.tmpdir(), "anthropic-skills-"));
const git = (...cmd) =>
  execFileSync("git", ["-C", temp, ...cmd], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });

try {
  git("init", "-q");
  git("config", "core.autocrlf", "false");
  git("fetch", "--quiet", "--depth=1", repo, ref);
  const commit = git("rev-parse", "FETCH_HEAD").trim();
  const date = git("show", "-s", "--format=%cI", commit).trim();
  git("checkout", "-q", commit, "--", ...skills.map((name) => "skills/" + name));

  const source = path.join(temp, "skills");
  for (const f of fs.readdirSync(source, { recursive: true })) {
    if (path.basename(f) === "__pycache__") {
      fs.rmSync(path.join(source, f), { recursive: true, force: true });
    }
  }

  const files = inventory(source, skills);
  const lock = { repository: repo, commit, date, skills, files };
  const currentProv = JSON.parse(fs.readFileSync(provenanceFile, "utf8"));

  if (check) {
    const localFiles = inventory(root, skills);
    if (
      JSON.stringify(localFiles) !== JSON.stringify(files) ||
      JSON.stringify(recorded()) !== JSON.stringify(lock)
    ) {
      throw new Error("本地 Anthropic 官方技能副本与上游锁文件不一致");
    }
    for (const name of skills) {
      const entry = currentProv[`${name}/SKILL.md`];
      if (!entry || entry.origin !== "third-party" || entry.repository !== repoDisplay) {
        throw new Error(`.provenance.json 来源记录不匹配：${name}/SKILL.md`);
      }
    }
    checkProvenanceCompleteness(currentProv);
    console.log(`OK ${commit} (${skills.length} skills, ${Object.keys(files).length} files)`);
  } else {
    for (const name of skills) {
      const dest = path.join(root, name);
      fs.rmSync(dest, { recursive: true, force: true });
      fs.cpSync(path.join(source, name), dest, { recursive: true });
    }
    fs.mkdirSync(path.dirname(lockFile), { recursive: true });
    fs.writeFileSync(lockFile, JSON.stringify(lock, null, 2) + "\n");
    const nextProv = expectedProvenance(currentProv);
    fs.writeFileSync(provenanceFile, JSON.stringify(nextProv, null, 2) + "\n");
    checkProvenanceCompleteness(nextProv);
    console.log(`Synced ${commit} (${skills.length} skills, ${Object.keys(files).length} files)`);
  }
} finally {
  fs.rmSync(temp, { recursive: true, force: true });
}
