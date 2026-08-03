"""Reviewed DepEd Revised K to 10 curriculum catalog.

This module is pure, deterministic, version-controlled application data. It
performs no database access, no network access, and no environment access at
import time, and it contains no student or school data.

Source traceability
--------------------
Catalog code:     DEPED_REVISED_K10
Catalog version:  1
Source title:     Revised K to 10 Curriculum
Source URL:       https://www.deped.gov.ph/revised-k-to-10-curriculum/
Reviewed date:    2026-08-03

This is the reviewed Revised K to 10 curriculum subject/offering catalog
only. It is not a full learning-competency or Skill catalog, and encoding it
in SkillTrack does not imply DepEd endorsement of this application.
"""

CATALOG_CODE = "DEPED_REVISED_K10"
CATALOG_VERSION = "1"
SOURCE_TITLE = "Revised K to 10 Curriculum"
SOURCE_URL = "https://www.deped.gov.ph/revised-k-to-10-curriculum/"
REVIEWED_DATE = "2026-08-03"
CATALOG_NOTE = (
    "Reviewed Revised K to 10 curriculum subject/offering catalog. Not a "
    "full learning-competency or Skill catalog. Encoding this catalog in "
    "SkillTrack does not imply DepEd endorsement."
)

FRAMEWORK_CODE = "DEPED_REVISED_K10"
FRAMEWORK_NAME = "DepEd Revised K to 10 Curriculum"
FRAMEWORK_IS_DEPED_STANDARD = True
FRAMEWORK_IS_ACTIVE = True

# (name, position) — position satisfies GradeLevel's position >= 1 constraint.
# Grade 11 and Grade 12 are intentionally excluded from Phase 2A.
GRADE_LEVELS = (
    ("Kindergarten", 1),
    ("Grade 1", 2),
    ("Grade 2", 3),
    ("Grade 3", 4),
    ("Grade 4", 5),
    ("Grade 5", 6),
    ("Grade 6", 7),
    ("Grade 7", 8),
    ("Grade 8", 9),
    ("Grade 9", 10),
    ("Grade 10", 11),
)

TLE_PARENT = "Technology and Livelihood Education (TLE)"
EPP_PARENT = "Edukasyong Pantahanan at Pangkabuhayan (EPP)"
MAPEH_PARENT = "MAPEH"

# (name, parent_name_or_None). Subject supports only one parent_subject, so
# every Grade 9-10 TLE specialization points directly at TLE_PARENT; its
# specialization category is preserved separately below, as readability-only
# metadata, not as a model relationship.
SUBJECTS = (
    # Standalone subjects (no parent).
    ("Kindergarten", None),
    ("Language", None),
    ("Reading and Literacy", None),
    ("Literacy", None),
    ("Makabansa", None),
    ("English", None),
    ("Filipino", None),
    ("Mathematics", None),
    ("Science", None),
    ("Araling Panlipunan", None),
    ("Good Manners and Right Conduct (GMRC)", None),
    ("Values Education", None),
    # MAPEH hierarchy.
    (MAPEH_PARENT, None),
    ("Music and Arts", MAPEH_PARENT),
    ("Physical Education and Health", MAPEH_PARENT),
    # EPP hierarchy (Grades 4-5).
    (EPP_PARENT, None),
    ("EPP – Agri-Fishery Arts", EPP_PARENT),
    ("EPP – Family and Consumer Science", EPP_PARENT),
    ("EPP – Industrial Arts", EPP_PARENT),
    ("EPP – Information and Communications Technology", EPP_PARENT),
    # TLE hierarchy (Grades 6-10).
    (TLE_PARENT, None),
    ("TLE – Agri-Fishery Arts", TLE_PARENT),
    ("TLE – Family and Consumer Science", TLE_PARENT),
    ("TLE – Industrial Arts", TLE_PARENT),
    ("TLE – Information and Communications Technology", TLE_PARENT),
    # Grade 9-10 TLE specializations — Agri-Fishery Arts.
    ("TLE – Agricultural Crop Production", TLE_PARENT),
    ("TLE – Animal Production", TLE_PARENT),
    ("TLE – Aquaculture (Fish Culture)", TLE_PARENT),
    ("TLE – Fish Capture", TLE_PARENT),
    ("TLE – Food and Beverage Processing", TLE_PARENT),
    # Grade 9-10 TLE specializations — Family and Consumer Science.
    ("TLE – Beauty Care Services", TLE_PARENT),
    ("TLE – Food Preparation", TLE_PARENT),
    ("TLE – Food Service", TLE_PARENT),
    ("TLE – Garments", TLE_PARENT),
    ("TLE – Handicraft", TLE_PARENT),
    ("TLE – Health and Wellness Massage", TLE_PARENT),
    ("TLE – Hotel Services", TLE_PARENT),
    ("TLE – Tourism Services", TLE_PARENT),
    # Grade 9-10 TLE specializations — Industrial Arts.
    ("TLE – Automotive and Small Engine Servicing", TLE_PARENT),
    ("TLE – Electrical and Electronics Servicing", TLE_PARENT),
    ("TLE – Residential Carpentry", TLE_PARENT),
    ("TLE – Residential Masonry and Tile Setting", TLE_PARENT),
    ("TLE – Residential Plumbing", TLE_PARENT),
    ("TLE – Shielded Metal Arc Welding (SMAW)", TLE_PARENT),
    # Grade 9-10 TLE specializations — Information and Communications Technology.
    ("TLE – Computer Programming", TLE_PARENT),
    ("TLE – Computer Systems Servicing", TLE_PARENT),
    ("TLE – Telecommunications", TLE_PARENT),
    ("TLE – Visual Arts", TLE_PARENT),
)

# Readability-only grouping metadata for the Grade 9-10 TLE specializations.
# Not a model relationship: Subject supports only one parent_subject, and
# every name below already points directly at TLE_PARENT in SUBJECTS.
TLE_SPECIALIZATION_CATEGORIES = {
    "Agri-Fishery Arts": (
        "TLE – Agricultural Crop Production",
        "TLE – Animal Production",
        "TLE – Aquaculture (Fish Culture)",
        "TLE – Fish Capture",
        "TLE – Food and Beverage Processing",
    ),
    "Family and Consumer Science": (
        "TLE – Beauty Care Services",
        "TLE – Food Preparation",
        "TLE – Food Service",
        "TLE – Garments",
        "TLE – Handicraft",
        "TLE – Health and Wellness Massage",
        "TLE – Hotel Services",
        "TLE – Tourism Services",
    ),
    "Industrial Arts": (
        "TLE – Automotive and Small Engine Servicing",
        "TLE – Electrical and Electronics Servicing",
        "TLE – Residential Carpentry",
        "TLE – Residential Masonry and Tile Setting",
        "TLE – Residential Plumbing",
        "TLE – Shielded Metal Arc Welding (SMAW)",
    ),
    "Information and Communications Technology": (
        "TLE – Computer Programming",
        "TLE – Computer Systems Servicing",
        "TLE – Telecommunications",
        "TLE – Visual Arts",
    ),
}

_GMRC = "Good Manners and Right Conduct (GMRC)"

_GRADES_4_5_OFFERINGS = (
    "Araling Panlipunan",
    "English",
    "Filipino",
    "Mathematics",
    "Science",
    _GMRC,
    MAPEH_PARENT,
    "Music and Arts",
    "Physical Education and Health",
    EPP_PARENT,
    "EPP – Agri-Fishery Arts",
    "EPP – Family and Consumer Science",
    "EPP – Industrial Arts",
    "EPP – Information and Communications Technology",
)

_GRADE_6_OFFERINGS = (
    "Araling Panlipunan",
    "English",
    "Filipino",
    "Mathematics",
    "Science",
    _GMRC,
    MAPEH_PARENT,
    "Music and Arts",
    "Physical Education and Health",
    TLE_PARENT,
    "TLE – Agri-Fishery Arts",
    "TLE – Family and Consumer Science",
    "TLE – Industrial Arts",
    "TLE – Information and Communications Technology",
)

_GRADES_7_8_OFFERINGS = (
    "Araling Panlipunan",
    "English",
    "Filipino",
    "Mathematics",
    "Science",
    "Values Education",
    MAPEH_PARENT,
    "Music and Arts",
    "Physical Education and Health",
    TLE_PARENT,
    "TLE – Agri-Fishery Arts",
    "TLE – Family and Consumer Science",
    "TLE – Industrial Arts",
    "TLE – Information and Communications Technology",
)

_GRADES_9_10_TLE_SPECIALIZATIONS = tuple(
    name
    for names in TLE_SPECIALIZATION_CATEGORIES.values()
    for name in names
)

_GRADES_9_10_OFFERINGS = (
    "Araling Panlipunan",
    "English",
    "Filipino",
    "Mathematics",
    "Science",
    "Values Education",
    MAPEH_PARENT,
    "Music and Arts",
    "Physical Education and Health",
    TLE_PARENT,
) + _GRADES_9_10_TLE_SPECIALIZATIONS

# grade_name -> tuple of subject names offered under FRAMEWORK_CODE.
CURRICULUM_OFFERINGS = {
    "Kindergarten": ("Kindergarten",),
    "Grade 1": (
        "Language",
        "Reading and Literacy",
        "Makabansa",
        "Mathematics",
        _GMRC,
    ),
    "Grade 2": (
        "English",
        "Literacy",
        "Makabansa",
        "Mathematics",
        _GMRC,
    ),
    "Grade 3": (
        "English",
        "Filipino",
        "Makabansa",
        "Mathematics",
        "Science",
        _GMRC,
    ),
    "Grade 4": _GRADES_4_5_OFFERINGS,
    "Grade 5": _GRADES_4_5_OFFERINGS,
    "Grade 6": _GRADE_6_OFFERINGS,
    "Grade 7": _GRADES_7_8_OFFERINGS,
    "Grade 8": _GRADES_7_8_OFFERINGS,
    "Grade 9": _GRADES_9_10_OFFERINGS,
    "Grade 10": _GRADES_9_10_OFFERINGS,
}


def validate_catalog():
    """Return a list of human-readable problems; empty when the catalog is
    internally consistent. Performs no database, network, or environment
    access — this checks only the literal data declared above.
    """
    problems = []

    subject_names = [name for name, _ in SUBJECTS]
    seen = set()
    duplicates = set()
    for name in subject_names:
        if name in seen:
            duplicates.add(name)
        seen.add(name)
    if duplicates:
        problems.append(
            f"Duplicate subject name(s) in SUBJECTS: {sorted(duplicates)}."
        )

    subject_name_set = set(subject_names)
    parent_by_name = dict(SUBJECTS)

    for name, parent_name in SUBJECTS:
        if parent_name is not None and parent_name not in subject_name_set:
            problems.append(
                f"Subject {name!r} references unknown parent {parent_name!r}."
            )

    for name in subject_name_set:
        visited = set()
        current = name
        while True:
            parent_name = parent_by_name.get(current)
            if parent_name is None or parent_name not in subject_name_set:
                break
            if parent_name == name or parent_name in visited:
                problems.append(
                    f"Circular parent_subject reference detected involving "
                    f"{name!r}."
                )
                break
            visited.add(parent_name)
            current = parent_name

    grade_names = [name for name, _ in GRADE_LEVELS]
    if len(set(grade_names)) != len(grade_names):
        problems.append("Duplicate grade level name(s) in GRADE_LEVELS.")

    grade_positions = [position for _, position in GRADE_LEVELS]
    if len(set(grade_positions)) != len(grade_positions):
        problems.append("Duplicate grade level position(s) in GRADE_LEVELS.")

    grade_name_set = set(grade_names)
    for grade_name, offering_names in CURRICULUM_OFFERINGS.items():
        if grade_name not in grade_name_set:
            problems.append(
                f"CURRICULUM_OFFERINGS references unknown grade level "
                f"{grade_name!r}."
            )
            continue
        if len(set(offering_names)) != len(offering_names):
            problems.append(
                f"Duplicate subject offering(s) for grade {grade_name!r}."
            )
        for subject_name in offering_names:
            if subject_name not in subject_name_set:
                problems.append(
                    f"CURRICULUM_OFFERINGS for grade {grade_name!r} "
                    f"references unknown subject {subject_name!r}."
                )

    for category_name, members in TLE_SPECIALIZATION_CATEGORIES.items():
        for member in members:
            if member not in subject_name_set:
                problems.append(
                    f"TLE_SPECIALIZATION_CATEGORIES {category_name!r} "
                    f"references unknown subject {member!r}."
                )

    return problems
