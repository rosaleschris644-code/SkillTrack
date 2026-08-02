import { handleAcademicsGet } from "@/lib/academics/handlers";
import { parseSkillList } from "@/lib/academics/types";

const DJANGO_SKILLS_PATH = "/api/academics/skills/";

export async function GET() {
  return handleAcademicsGet(DJANGO_SKILLS_PATH, parseSkillList);
}
