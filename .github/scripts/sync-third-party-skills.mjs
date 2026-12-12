import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(fileURLToPath(new URL("../..", import.meta.url)));
const lockFile = path.join(root, ".github", "upstream-lock.json");
const provenanceFile = path.join(root, ".provenance.json");

const args = process.argv.slice(2);
const check = args.includes("--check");
const strict = args.includes("--strict") || check;

function normalizeRepo(url) {
  const cleaned = String(url || "").trim().replace(/\/+$/, "").replace(/\.git$/i, "");
  if (!/^https:\/\/[^\s\\?#]+$/i.test(cleaned)) {
    throw new Error("无效的上游仓库地址：" + url);
  }
  return cleaned;
}

function readJson(file, fallback) {
  if (!fs.existsSync(file)) return fallback;
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function sha256(file) {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function inventoryDir(dir, prefix) {
  const result = {};
  if (!fs.existsSync(dir)) throw new Error("缺少技能目录：" + prefix);
  const walk = (current) => {
    for (const entry of fs.readdirSync(current).sort()) {
      if (entry === ".DS_Store" || entry === "__pycache__") continue;
      const full = path.join(current, entry);
      const st = fs.lstatSync(full);
      if (st.isDirectory()) walk(full);
      else if (st.isFile()) {
        const rel = path.relative(dir, full).split(path.sep).join("/");
        result[`${prefix}/${rel}`] = sha256(full);
      } else {
        throw new Error("技能副本包含非普通文件：" + full);
      }
    }
  };
  walk(dir);
  return result;
}

function validateProvenance(records) {
  for (const entry of fs.readdirSync(root)) {
    if (entry.startsWith(".")) continue;
    const full = path.join(root, entry);
    if (!fs.statSync(full).isDirectory()) continue;
    if (!fs.existsSync(path.join(full, "SKILL.md"))) continue;
    const key = `${entry}/SKILL.md`;
    if (!Object.hasOwn(records, key)) {
      throw new Error(".provenance.json 缺少技能记录：" + key);
    }
  }
  for (const [key, record] of Object.entries(records)) {
    if (!fs.existsSync(path.join(root, key))) {
      throw new Error(".provenance.json 包含不存在的文件：" + key);
    }
    if (!record || (record.origin !== "self" && record.origin !== "third-party")) {
      throw new Error(".provenance.json 来源类型无效：" + key);
    }
    if (record.origin === "third-party" && !record.repository) {
      throw new Error(".provenance.json 第三方技能缺少 repository：" + key);
    }
  }
}

function groupThirdParty(records) {
  const groups = new Map();
  for (const [key, record] of Object.entries(records)) {
    if (record?.origin !== "third-party" || !record.repository) continue;
    const match = key.match(/^([^/]+)\/SKILL\.md$/);
    if (!match) throw new Error("不支持的技能键格式：" + key);
    const name = match[1];
    const repo = normalizeRepo(record.repository);
    if (!groups.has(repo)) groups.set(repo, []);
    groups.get(repo).push(name);
  }
  for (const list of groups.values()) list.sort();
  return groups;
}

function locateSkillPath(treeFiles, name) {
  const fileSet = new Set(treeFiles);
  for (const candidate of [`skills/${name}`, name, `.agents/skills/${name}`]) {
    if (fileSet.has(`${candidate}/SKILL.md`)) return candidate;
  }
  if (fileSet.has("SKILL.md")) return ".";
  throw new Error(`上游仓库中未找到技能 ${name} 的 SKILL.md`);
}

function findRootLicense(treeFiles) {
  const candidates = ["LICENSE", "LICENSE.txt", "LICENSE.md", "LICENSE-MIT", "LICENSE-APACHE"];
  const topLevel = treeFiles.filter((p) => !p.includes("/"));
  for (const want of candidates) {
    const found = topLevel.find((p) => p.toLowerCase() === want.toLowerCase());
    if (found) return found;
  }
  return null;
}

function hasLocalLicense(dir) {
  return fs
    .readdirSync(dir)
    .some((entry) => /^license(?:\.[^.]+)?$/i.test(entry) && fs.statSync(path.join(dir, entry)).isFile());
}

function validateSkillMd(file) {
  const text = fs.readFileSync(file, "utf8");
  if (!text.trim() || !text.startsWith("---")) {
    throw new Error("无效的 SKILL.md（缺少 YAML frontmatter）：" + file);
  }
}

function fetchRepoSkills(repo, skillNames, targetRef) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "skills-sync-"));
  const git = (...cmd) =>
    execFileSync("git", ["-C", temp, ...cmd], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
  try {
    git("init", "-q");
    git("config", "core.autocrlf", "false");
    git("fetch", "--quiet", "--depth=1", repo + ".git", targetRef);
    const commit = git("rev-parse", "FETCH_HEAD").trim();
    const date = git("show", "-s", "--format=%cI", commit).trim();
    const treeFiles = git("ls-tree", "-r", "--name-only", commit)
      .split(/\r?\n/)
      .filter(Boolean);

    const skillPaths = new Map();
    const checkoutPaths = new Set();
    for (const name of skillNames) {
      const upstreamDir = locateSkillPath(treeFiles, name);
      skillPaths.set(name, upstreamDir);
      if (upstreamDir === ".") {
        for (const f of treeFiles) checkoutPaths.add(f);
      } else {
        checkoutPaths.add(upstreamDir);
      }
    }
    const rootLicense = findRootLicense(treeFiles);
    if (rootLicense) checkoutPaths.add(rootLicense);

    git("checkout", "-q", commit, "--", ...checkoutPaths);

    const stagedRoot = path.join(temp, ".staged");
    fs.mkdirSync(stagedRoot, { recursive: true });

    const files = {};
    const pathsRecord = {};
    for (const name of skillNames) {
      const upstreamDir = skillPaths.get(name);
      pathsRecord[name] = upstreamDir;
      const srcDir = upstreamDir === "." ? temp : path.join(temp, upstreamDir);
      const outDir = path.join(stagedRoot, name);
      fs.mkdirSync(outDir, { recursive: true });

      const copyTree = (src, dst) => {
        for (const entry of fs.readdirSync(src).sort()) {
          if (entry === ".git" || entry === ".staged" || entry === ".DS_Store" || entry === "__pycache__") {
            continue;
          }
          const from = path.join(src, entry);
          const to = path.join(dst, entry);
          const st = fs.lstatSync(from);
          if (st.isDirectory()) {
            fs.mkdirSync(to, { recursive: true });
            copyTree(from, to);
          } else if (st.isFile()) {
            fs.copyFileSync(from, to);
          } else {
            throw new Error(`上游技能 ${name} 包含非普通文件：${from}`);
          }
        }
      };
      copyTree(srcDir, outDir);

      if (!hasLocalLicense(outDir) && rootLicense) {
        fs.copyFileSync(path.join(temp, rootLicense), path.join(outDir, "LICENSE"));
      }
      validateSkillMd(path.join(outDir, "SKILL.md"));
      Object.assign(files, inventoryDir(outDir, name));
    }

    return {
      commit,
      date,
      skills: skillNames,
      paths: pathsRecord,
      files,
      stagedRoot,
      cleanup: () => fs.rmSync(temp, { recursive: true, force: true }),
    };
  } catch (err) {
    fs.rmSync(temp, { recursive: true, force: true });
    throw err;
  }
}

const provenance = readJson(provenanceFile, null);
if (!provenance || typeof provenance !== "object") {
  throw new Error("无法读取 .provenance.json");
}
validateProvenance(provenance);

const groups = groupThirdParty(provenance);
const existingLock = readJson(lockFile, { repositories: {} });
const nextRepos = {};
const updatedSkills = [];
const warnings = [];

for (const [repo, skillNames] of [...groups.entries()].sort(([a], [b]) => a.localeCompare(b))) {
  const prev = existingLock.repositories?.[repo];
  const targetRef = check ? prev?.commit : "HEAD";
  if (check && !targetRef) {
    throw new Error(`锁文件缺少仓库记录：${repo}`);
  }

  let fetched;
  try {
    fetched = fetchRepoSkills(repo, skillNames, targetRef);
  } catch (err) {
    if (strict) throw err;
    // 同步模式下单个上游偶发不可达时保留现有本地副本与锁记录，不中断其他仓库同步。
    warnings.push(`${repo}: ${err.message}`);
    if (prev) nextRepos[repo] = prev;
    continue;
  }

  try {
    const localFiles = {};
    for (const name of skillNames) {
      if (fs.existsSync(path.join(root, name))) {
        Object.assign(localFiles, inventoryDir(path.join(root, name), name));
      }
    }

    if (check) {
      const expected = {
        commit: fetched.commit,
        date: fetched.date,
        skills: fetched.skills,
        paths: fetched.paths,
        files: fetched.files,
      };
      if (
        JSON.stringify(localFiles) !== JSON.stringify(fetched.files) ||
        JSON.stringify(prev) !== JSON.stringify(expected)
      ) {
        throw new Error(`本地第三方技能与上游锁文件不一致：${repo} (${skillNames.join(", ")})`);
      }
      nextRepos[repo] = expected;
    } else {
      const sameFilesAsLocal = JSON.stringify(localFiles) === JSON.stringify(fetched.files);
      const sameSkillsAsLock =
        prev &&
        JSON.stringify(prev.skills) === JSON.stringify(fetched.skills) &&
        JSON.stringify(prev.files) === JSON.stringify(fetched.files);

      if (sameFilesAsLocal && sameSkillsAsLock) {
        // 上游仅改动非技能文件时保持原锁定 commit，避免制造无意义的空同步提交。
        nextRepos[repo] = prev;
      } else {
        for (const name of skillNames) {
          const prevSkillFiles = Object.fromEntries(
            Object.entries(localFiles).filter(([k]) => k.startsWith(`${name}/`)),
          );
          const nextSkillFiles = Object.fromEntries(
            Object.entries(fetched.files).filter(([k]) => k.startsWith(`${name}/`)),
          );
          if (JSON.stringify(prevSkillFiles) !== JSON.stringify(nextSkillFiles)) {
            updatedSkills.push(name);
          }
          const dest = path.join(root, name);
          fs.rmSync(dest, { recursive: true, force: true });
          fs.cpSync(path.join(fetched.stagedRoot, name), dest, { recursive: true });
        }
        nextRepos[repo] = {
          commit: fetched.commit,
          date: fetched.date,
          skills: fetched.skills,
          paths: fetched.paths,
          files: fetched.files,
        };
      }
    }
  } finally {
    fetched.cleanup();
  }
}

if (check) {
  const lockedRepos = Object.keys(existingLock.repositories || {}).sort();
  const activeRepos = Object.keys(nextRepos).sort();
  if (JSON.stringify(lockedRepos) !== JSON.stringify(activeRepos)) {
    throw new Error("锁文件仓库列表与 .provenance.json 不一致");
  }
  const totalSkills = [...groups.values()].reduce((n, list) => n + list.length, 0);
  const totalFiles = Object.values(nextRepos).reduce(
    (n, r) => n + Object.keys(r.files).length,
    0,
  );
  console.log(`OK (${groups.size} repos, ${totalSkills} third-party skills, ${totalFiles} files)`);
} else {
  fs.mkdirSync(path.dirname(lockFile), { recursive: true });
  fs.writeFileSync(lockFile, JSON.stringify({ repositories: nextRepos }, null, 2) + "\n");
  validateProvenance(provenance);
  const summary = updatedSkills.length ? updatedSkills.join(", ") : "无技能内容变更";
  console.log(`Synced (${groups.size} repos) -> updated: ${summary}`);
  if (warnings.length) {
    for (const w of warnings) console.warn("::warning::" + w);
  }
}
