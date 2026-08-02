import { handleAccountsGet } from "@/lib/accounts/handlers";
import { parseStudentPickerList } from "@/lib/accounts/types";

const DJANGO_STUDENTS_PATH = "/api/auth/students/";

export async function GET() {
  return handleAccountsGet(DJANGO_STUDENTS_PATH, parseStudentPickerList);
}
