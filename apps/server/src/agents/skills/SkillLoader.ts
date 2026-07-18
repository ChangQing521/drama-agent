import fs from 'fs';
import path from 'path';

/**
 * Root directory for skill files.
 * Resolved to monorepo root: apps/server/src/agents/skills -> ../../../../../data/skills
 */
const SKILLS_ROOT = path.resolve(__dirname, '..', '..', '..', '..', '..', 'data', 'skills');

/**
 * A loaded skill file with its metadata.
 */
export interface Skill {
  /** Category directory (e.g. "decision", "execution", "supervision") */
  category: string;
  /** File name without extension (e.g. "script_decision") */
  name: string;
  /** Full Markdown content of the skill file */
  content: string;
  /** Absolute file path on disk */
  filePath: string;
}

/**
 * Load a single skill file by category and name.
 *
 * @param category - The subdirectory under data/skills (e.g. "decision", "execution", "supervision")
 * @param name     - The file name without .md extension (e.g. "script_decision")
 * @returns The loaded Skill object
 * @throws If the file does not exist
 */
export function loadSkill(category: string, name: string): Skill {
  const filePath = path.join(SKILLS_ROOT, category, `${name}.md`);

  if (!fs.existsSync(filePath)) {
    throw new Error(`Skill not found: ${category}/${name} (looked at ${filePath})`);
  }

  const content = fs.readFileSync(filePath, 'utf-8');

  return { category, name, content, filePath };
}

/**
 * List all skill names available in a given category.
 *
 * @param category - The subdirectory under data/skills
 * @returns Array of skill names (without .md extension)
 * @throws If the category directory does not exist
 */
export function listSkills(category: string): string[] {
  const dirPath = path.join(SKILLS_ROOT, category);

  if (!fs.existsSync(dirPath)) {
    throw new Error(`Skill category not found: ${category} (looked at ${dirPath})`);
  }

  return fs.readdirSync(dirPath)
    .filter((file) => file.endsWith('.md'))
    .map((file) => file.replace(/\.md$/, ''));
}
