import re
from typing import Dict, Optional


_LANGUAGE_SPECS: Dict[str, Dict[str, str]] = {
    "csharp": {
        "tag": "csharp",
        "label": "C# (.NET)",
        "style_note": "Follow .NET coding conventions, XML doc comments, and clear naming",
        "starter": (
            "// AccessEd Student Submission\n"
            "// Topic: {topic}\n\n"
            "using System;\n\n"
            "public class Solution\n"
            "{{\n"
            "    public static void Solve()\n"
            "    {{\n"
            "        // TODO: Implement your .NET solution here\n"
            "        Console.WriteLine(\"Validating solution...\");\n"
            "    }}\n\n"
            "    public static void Main(string[] args)\n"
            "    {{\n"
            "        Solve();\n"
            "    }}\n"
            "}}"
        ),
        "concept_example": (
            "// C# (.NET) Demonstration: {topic}\n"
            "using System;\n\n"
            "public class ConceptDemo\n"
            "{{\n"
            "    public static void Main()\n"
            "    {{\n"
            "        Console.WriteLine(\"Accessible {topic} execution ready.\");\n"
            "    }}\n"
            "}}"
        ),
    },
    "java": {
        "tag": "java",
        "label": "Java",
        "style_note": "Follow clean Java OOP conventions, Javadoc comments, and strong typing",
        "starter": (
            "// AccessEd Student Submission\n"
            "// Topic: {topic}\n\n"
            "public class Solution {{\n"
            "    public static void solveProblem() {{\n"
            "        // TODO: Implement your Java solution here\n"
            "        System.out.println(\"Validating solution...\");\n"
            "    }}\n\n"
            "    public static void main(String[] args) {{\n"
            "        solveProblem();\n"
            "    }}\n"
            "}}"
        ),
        "concept_example": (
            "// Java Demonstration: {topic}\n"
            "public class ConceptDemo {{\n"
            "    public static void main(String[] args) {{\n"
            "        System.out.println(\"Accessible {topic} execution ready.\");\n"
            "    }}\n"
            "}}"
        ),
    },
    "javascript": {
        "tag": "javascript",
        "label": "JavaScript",
        "style_note": "Use modern ES6+ syntax, modular functions, and JSDoc comments",
        "starter": (
            "// AccessEd Student Submission\n"
            "// Topic: {topic}\n\n"
            "export function solveProblem() {{\n"
            "  // TODO: Implement your JavaScript solution here\n"
            "}}\n\n"
            "console.log('Validating solution...');"
        ),
        "concept_example": (
            "// JavaScript Demonstration: {topic}\n"
            "function demonstrateConcept() {{\n"
            "  return 'Accessible {topic} example ready.';\n"
            "}}\n"
            "console.log(demonstrateConcept());"
        ),
    },
    "cpp": {
        "tag": "cpp",
        "label": "C++",
        "style_note": "Use modern standard C++ headers, clear ownership, and const-correctness",
        "starter": (
            "// AccessEd Student Submission\n"
            "// Topic: {topic}\n\n"
            "#include <iostream>\n\n"
            "void solveProblem() {{\n"
            "    // TODO: Implement your C++ solution here\n"
            "}}\n\n"
            "int main() {{\n"
            "    std::cout << \"Validating solution...\" << std::endl;\n"
            "    solveProblem();\n"
            "    return 0;\n"
            "}}"
        ),
        "concept_example": (
            "// C++ Demonstration: {topic}\n"
            "#include <iostream>\n"
            "int main() {{\n"
            "    std::cout << \"Accessible {topic} example ready.\" << std::endl;\n"
            "    return 0;\n"
            "}}"
        ),
    },
    "sql": {
        "tag": "sql",
        "label": "SQL",
        "style_note": "Write ANSI-compliant SQL queries with clear aliases and indexing notes",
        "starter": (
            "-- AccessEd Student Submission\n"
            "-- Topic: {topic}\n\n"
            "SELECT id, title, created_at\n"
            "FROM curriculum_records\n"
            "ORDER BY created_at DESC;"
        ),
        "concept_example": (
            "-- SQL Demonstration: {topic}\n"
            "SELECT course_id, COUNT(*) AS module_count\n"
            "FROM modules\n"
            "GROUP BY course_id;"
        ),
    },
    "python": {
        "tag": "python",
        "label": "Python",
        "style_note": "Follow PEP 8 conventions, clear naming, and type annotations",
        "starter": (
            "# AccessEd Student Submission\n"
            "# Topic: {topic}\n\n"
            "def solve_problem():\n"
            "    # TODO: Implement your Python solution here\n"
            "    pass\n\n"
            "if __name__ == '__main__':\n"
            "    print('Validating solution...')"
        ),
        "concept_example": (
            "# Python Demonstration: {topic}\n"
            "def validate_example(value: str) -> bool:\n"
            "    return bool(value and value.strip())\n"
        ),
    },
    "generic": {
        "tag": "text",
        "label": "Target Course Language",
        "style_note": "Follow clean modular architecture, clear naming, and inline documentation",
        "starter": (
            "// Topic: {topic}\n"
            "// Implement in your course's primary language or structured pseudocode\n\n"
            "function solveProblem(input):\n"
            "    // TODO: Validate inputs, process core logic, return result\n"
            "    return result"
        ),
        "concept_example": (
            "// Structured Blueprint: {topic}\n"
            "step 1: Define clear inputs and invariants\n"
            "step 2: Process components modularly\n"
            "step 3: Verify outputs and accessibility"
        ),
    },
}


def infer_language_spec(*hints: Optional[str]) -> Dict[str, str]:
    """Infers programming language/framework conventions from course, filename, or topic."""
    combined = " ".join(str(h or "") for h in hints).lower()
    if any(k in combined for k in (".net", "dotnet", "c#", "csharp", "asp.net", "entity framework", "blazor")):
        return _LANGUAGE_SPECS["csharp"]
    if any(k in combined for k in ("javascript", "typescript", "node.js", "nodejs", "react", "angular", "vue", "ecmascript")):
        return _LANGUAGE_SPECS["javascript"]
    if re.search(r"\b(java|spring|springboot|spring boot|jvm|hibernate|maven|gradle)\b", combined):
        return _LANGUAGE_SPECS["java"]
    if any(k in combined for k in ("c++", "cpp")):
        return _LANGUAGE_SPECS["cpp"]
    if re.search(r"\b(sql|postgres|postgresql|mysql|sqlite|rdbms)\b", combined):
        return _LANGUAGE_SPECS["sql"]
    if re.search(r"\b(python|django|flask|fastapi|cpython|pytest)\b", combined):
        return _LANGUAGE_SPECS["python"]
    return _LANGUAGE_SPECS["generic"]
