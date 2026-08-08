import { handleParentPortalGet } from "@/lib/parent-portal/handlers";
import { parseLinkedStudentList } from "@/lib/parent-portal/types";

const DJANGO_LINKED_STUDENTS_PATH = "/api/parent/linked-students/";

export async function GET() {
  return handleParentPortalGet(
    DJANGO_LINKED_STUDENTS_PATH,
    parseLinkedStudentList,
  );
}
