'use strict';
// Question bank for the Coder's Challenge. It lives on the SERVER so correct answers,
// test cases and grading patterns are never sent to the browser.
const CODE_QUESTION_BANK = {
  JavaScript: {
    easy: [
      {
        type: "code-write",
        prompt:
          "Write a function named `add` that takes two numbers and returns their sum.",
        starter: "function add(a, b) {\n  // your code here\n}",
        grader: "js-exec",
        functionName: "add",
        testCases: [
          { args: [2, 3], expected: 5 },
          { args: [10, -4], expected: 6 },
          { args: [0, 0], expected: 0 },
        ],
      },
      {
        type: "code-write",
        prompt:
          "Write a function named `isEven` that returns true if a number is even, and false otherwise.",
        starter: "function isEven(n) {\n  // your code here\n}",
        grader: "js-exec",
        functionName: "isEven",
        testCases: [
          { args: [4], expected: true },
          { args: [7], expected: false },
          { args: [0], expected: true },
        ],
      },
      {
        code: "let arr = [1, 2, 3];\nconsole.log(arr.length);",
        q: "What does this print?",
        options: ["3", "2", "4", "undefined"],
        correct: 0,
      },
    ],
    medium: [
      {
        type: "code-write",
        prompt:
          "Write a function named `reverseString` that returns the reverse of a given string.",
        starter: "function reverseString(str) {\n  // your code here\n}",
        grader: "js-exec",
        functionName: "reverseString",
        testCases: [
          { args: ["abc"], expected: "cba" },
          { args: ["racecar"], expected: "racecar" },
          { args: ["Hello"], expected: "olleH" },
        ],
      },
      {
        code: "console.log(typeof null);",
        q: "What does this print?",
        options: ["object", "null", "undefined", "number"],
        correct: 0,
      },
      {
        type: "code-write",
        prompt:
          "Write a function named `sumArray` that takes an array of numbers and returns their total. Use a loop or `reduce`.",
        starter: "function sumArray(nums) {\n  // your code here\n}",
        grader: "js-exec",
        functionName: "sumArray",
        testCases: [
          { args: [[1, 2, 3]], expected: 6 },
          { args: [[]], expected: 0 },
          { args: [[-1, 1, 5]], expected: 5 },
        ],
      },
    ],
    hard: [
      {
        code: 'console.log([..."abc"]);',
        q: "What does this print?",
        options: ["['a', 'b', 'c']", "'abc'", "undefined", "Error"],
        correct: 0,
      },
      {
        code: "function outer() {\n  let count = 0;\n  return function () { return ++count; };\n}\nlet counter = outer();\nconsole.log(counter() + counter());",
        q: "What does this print?",
        options: ["3", "2", "11", "NaN"],
        correct: 0,
      },
      {
        type: "code-write",
        prompt:
          'Write a function named `fizzBuzz` that takes a number `n` and returns an array of strings for 1 to `n`: "Fizz" for multiples of 3, "Buzz" for multiples of 5, "FizzBuzz" for multiples of both, otherwise the number as a string.',
        starter: "function fizzBuzz(n) {\n  // your code here\n}",
        grader: "js-exec",
        functionName: "fizzBuzz",
        testCases: [
          { args: [1], expected: ["1"] },
          { args: [5], expected: ["1", "2", "Fizz", "4", "Buzz"] },
          {
            args: [15],
            expected: ["1","2","Fizz","4","Buzz","Fizz","7","8","Fizz","Buzz","11","Fizz","13","14","FizzBuzz"],
          },
        ],
      },
    ],
    theory: [
      {
        q: 'What does "hoisting" mean in JavaScript?',
        options: [
          "Variable and function declarations are conceptually moved to the top of their scope before execution",
          "Code automatically runs in a Web Worker for performance",
          "Variables are deleted from memory once a function returns",
          "All variables are converted to strings during comparison",
        ],
        correct: 0,
      },
      {
        q: "What is a closure in JavaScript?",
        options: [
          "A function that retains access to variables from its outer scope even after that scope has finished executing",
          "A loop that never terminates",
          "A method that closes a network connection",
          "A way to permanently freeze an object's properties",
        ],
        correct: 0,
      },
    ],
  },
  Python: {
    easy: [
      {
        type: "code-write",
        prompt:
          "Write a function named `add` that takes two numbers and returns their sum.",
        starter: "def add(a, b):\n    # your code here\n    pass",
        grader: "pattern",
        requiredPatterns: [/def\s+add\s*\(/i, /return[^\n]*\+/i],
      },
      {
        type: "code-write",
        prompt:
          "Write a function named `is_even` that returns True if a number is even, and False otherwise.",
        starter: "def is_even(n):\n    # your code here\n    pass",
        grader: "pattern",
        requiredPatterns: [/def\s+is_even\s*\(/i, /%\s*2/],
      },
      {
        code: 'print(len("hello"))',
        q: "What does this print?",
        options: ["5", "4", "6", "Error"],
        correct: 0,
      },
    ],
    medium: [
      {
        type: "code-write",
        prompt:
          "Write a function named `reverse_string` that returns the reverse of a given string.",
        starter: "def reverse_string(s):\n    # your code here\n    pass",
        grader: "pattern",
        requiredPatterns: [
          /def\s+reverse_string\s*\(/i,
          /\[::-1\]|reversed\s*\(/i,
        ],
      },
      {
        code: "a = [1, 2, 3]\nb = a\nb.append(4)\nprint(a)",
        q: "What does this print?",
        options: ["[1, 2, 3, 4]", "[1, 2, 3]", "Error", "[4]"],
        correct: 0,
      },
      {
        type: "code-write",
        prompt:
          "Write a function named `sum_array` that takes a list of numbers and returns their total. Use a loop or `sum()`.",
        starter: "def sum_array(nums):\n    # your code here\n    pass",
        grader: "pattern",
        requiredPatterns: [
          /def\s+sum_array\s*\(/i,
          /for\s+\w+\s+in|sum\s*\(/i,
          /return/i,
        ],
      },
    ],
    hard: [
      {
        code: "def f(x, lst=[]):\n    lst.append(x)\n    return lst\nprint(f(1))\nprint(f(2))",
        q: "What does the second print statement output?",
        options: ["[1, 2]", "[2]", "[1]", "Error"],
        correct: 0,
      },
      {
        code: "print(2 ** 3 ** 2)",
        q: "What does this print?",
        options: ["512", "64", "81", "Error"],
        correct: 0,
      },
      {
        type: "code-write",
        prompt:
          'Write a function named `fizz_buzz` that takes a number `n` and returns a list of strings for 1 to `n`: "Fizz" for multiples of 3, "Buzz" for multiples of 5, "FizzBuzz" for multiples of both, otherwise the number as a string.',
        starter: "def fizz_buzz(n):\n    # your code here\n    pass",
        grader: "pattern",
        requiredPatterns: [
          /def\s+fizz_buzz\s*\(/i,
          /for\s+\w+\s+in|while\s/i,
          /%\s*3/,
          /%\s*5/,
          /Fizz/,
          /Buzz/,
          /return/i,
        ],
      },
    ],
    theory: [
      {
        q: "What is PEP 8?",
        options: [
          "Python's official style guide for writing readable, consistent code",
          "A built-in module for parsing JSON",
          "The specification for Python's garbage collector",
          "A performance benchmark suite for the interpreter",
        ],
        correct: 0,
      },
      {
        q: 'What does "duck typing" mean in Python?',
        options: [
          "An object's suitability for an operation is determined by whether it has the right methods/attributes, not its actual type",
          "Python automatically converts integers to floats when needed",
          "A naming convention where classes are named after animals",
          "A restriction that prevents mixing data types in a list",
        ],
        correct: 0,
      },
    ],
  },
  Java: {
    easy: [
      {
        type: "code-write",
        prompt:
          "Write a method named `add` that takes two ints and returns their sum.",
        starter: "int add(int a, int b) {\n  // your code here\n}",
        grader: "pattern",
        requiredPatterns: [
          /add\s*\(\s*int\s+\w+\s*,\s*int\s+\w+\s*\)/i,
          /return[^\n;]*\+/i,
        ],
      },
      {
        type: "code-write",
        prompt:
          "Write a method named `isEven` that returns true if a number is even, and false otherwise.",
        starter: "boolean isEven(int n) {\n  // your code here\n}",
        grader: "pattern",
        requiredPatterns: [/isEven\s*\(/i, /%\s*2/],
      },
      {
        code: "System.out.println(10 % 3);",
        q: "What does this print?",
        options: ["1", "3", "0", "3.33"],
        correct: 0,
      },
    ],
    medium: [
      {
        type: "code-write",
        prompt:
          "Write a method named `reverseString` that returns the reverse of a given String.",
        starter: "String reverseString(String s) {\n  // your code here\n}",
        grader: "pattern",
        requiredPatterns: [
          /reverseString\s*\(/i,
          /StringBuilder|reverse\s*\(\s*\)/i,
        ],
      },
      {
        code: 'System.out.println("5" + 3 + 2);',
        q: "What does this print?",
        options: ["532", "10", "55555", "Error"],
        correct: 0,
      },
      {
        type: "code-write",
        prompt:
          "Write a method named `sumArray` that takes an int array and returns the sum of its elements.",
        starter: "int sumArray(int[] nums) {\n  // your code here\n}",
        grader: "pattern",
        requiredPatterns: [
          /sumArray\s*\(\s*int\s*\[\s*\]\s*\w+\s*\)/i,
          /for\s*\(|while\s*\(/i,
          /return/i,
        ],
      },
    ],
    hard: [
      {
        code: "class Test {\n  static int counter = 0;\n  static int increment() { return ++counter; }\n  public static void main(String[] args) {\n    System.out.println(increment() + increment());\n  }\n}",
        q: "What does this print?",
        options: ["3", "2", "11", "Error"],
        correct: 0,
      },
      {
        code: "System.out.println(Integer.MAX_VALUE + 1);",
        q: "What does this print?",
        options: ["-2147483648", "2147483648", "Error", "0"],
        correct: 0,
      },
      {
        type: "code-write",
        prompt:
          'Write a method named `fizzBuzz` that takes an int `n` and prints the numbers 1 to `n`, one per line: "Fizz" for multiples of 3, "Buzz" for multiples of 5, "FizzBuzz" for multiples of both.',
        starter: "void fizzBuzz(int n) {\n  // your code here\n}",
        grader: "pattern",
        requiredPatterns: [
          /fizzBuzz\s*\(\s*int\s+\w+\s*\)/i,
          /for\s*\(|while\s*\(/i,
          /%\s*3/,
          /%\s*5/,
          /Fizz/,
          /Buzz/,
          /System\.out\.print/i,
        ],
      },
    ],
    theory: [
      {
        q: "What's a key difference between an abstract class and an interface in Java?",
        options: [
          "An abstract class can hold state (fields) and constructors, while a traditional interface cannot",
          "Interfaces can only be used with primitive types",
          "Abstract classes cannot have any methods at all",
          "Interfaces automatically run on separate threads",
        ],
        correct: 0,
      },
      {
        q: "What is the JVM and what does it do?",
        options: [
          "The Java Virtual Machine — it executes compiled Java bytecode so programs can run on any platform",
          "A tool that converts Java source directly into platform installers",
          "A cloud service that hosts Java web applications",
          "A testing framework built into the language",
        ],
        correct: 0,
      },
    ],
  },
  "C++": {
    easy: [
      {
        type: "code-write",
        prompt:
          "Write a function named `add` that takes two ints and returns their sum.",
        starter: "int add(int a, int b) {\n  // your code here\n}",
        grader: "pattern",
        requiredPatterns: [
          /add\s*\(\s*int\s+\w+\s*,\s*int\s+\w+\s*\)/i,
          /return[^\n;]*\+/i,
        ],
      },
      {
        type: "code-write",
        prompt:
          "Write a function named `isEven` that returns true if a number is even, and false otherwise.",
        starter: "bool isEven(int n) {\n  // your code here\n}",
        grader: "pattern",
        requiredPatterns: [/isEven\s*\(/i, /%\s*2/],
      },
      {
        code: "cout << 10 % 3;",
        q: "What does this print?",
        options: ["1", "3", "0", "3.33"],
        correct: 0,
      },
    ],
    medium: [
      {
        type: "code-write",
        prompt:
          "Write a function named `reverseString` that returns the reverse of a given string.",
        starter: "string reverseString(string s) {\n  // your code here\n}",
        grader: "pattern",
        requiredPatterns: [/reverseString\s*\(/i, /reverse\s*\(|for\s*\(/i],
      },
      {
        code: "int arr[] = {1, 2, 3, 4};\ncout << sizeof(arr) / sizeof(arr[0]);",
        q: "What does this print?",
        options: ["4", "16", "4 bytes", "Error"],
        correct: 0,
      },
      {
        type: "code-write",
        prompt:
          "Write a function named `sumArray` that takes an int array and its size, and returns the sum of the elements.",
        starter: "int sumArray(int arr[], int size) {\n  // your code here\n}",
        grader: "pattern",
        requiredPatterns: [
          /sumArray\s*\(\s*int\s*(\*\s*\w+|\w+\s*\[\s*\])\s*,\s*int\s+\w+\s*\)/i,
          /for\s*\(|while\s*\(/i,
          /return/i,
        ],
      },
    ],
    hard: [
      {
        code: "int x = 10;\nint *p = &x;\n*p = 20;\ncout << x;",
        q: "What does this print?",
        options: ["20", "10", "Error", "The address of x"],
        correct: 0,
      },
      {
        code: "void f(int &x) { x *= 2; }\nint main() {\n  int a = 5;\n  f(a);\n  cout << a;\n}",
        q: "What does this print?",
        options: ["10", "5", "Compile error", "0"],
        correct: 0,
      },
      {
        type: "code-write",
        prompt:
          'Write a function named `fizzBuzz` that takes an int `n` and prints the numbers 1 to `n`, one per line: "Fizz" for multiples of 3, "Buzz" for multiples of 5, "FizzBuzz" for multiples of both.',
        starter: "void fizzBuzz(int n) {\n  // your code here\n}",
        grader: "pattern",
        requiredPatterns: [
          /fizzBuzz\s*\(\s*int\s+\w+\s*\)/i,
          /for\s*\(|while\s*\(/i,
          /%\s*3/,
          /%\s*5/,
          /Fizz/,
          /Buzz/,
          /cout|printf/i,
        ],
      },
    ],
    theory: [
      {
        q: "What's the difference between the stack and the heap in C++?",
        options: [
          "The stack stores automatic/local variables with scope-based lifetime; the heap stores dynamically allocated memory managed manually",
          "The stack and heap are two names for the same memory region",
          "The heap is used only for storing string literals",
          "The stack has unlimited size while the heap is fixed at compile time",
        ],
        correct: 0,
      },
      {
        q: "What does RAII stand for in C++, and what is it used for?",
        options: [
          "Resource Acquisition Is Initialization — tying a resource's lifetime to an object's lifetime so cleanup happens automatically",
          "Random Access Integer Indexing — a technique for fast array lookups",
          "Runtime Allocation Isolation Interface — a memory sandboxing feature",
          "Recursive Algorithm Iteration Instruction — a loop optimization method",
        ],
        correct: 0,
      },
    ],
  },
  C: {
    easy: [
      {
        type: "code-write",
        prompt:
          "Write a function named `add` that takes two ints and returns their sum.",
        starter: "int add(int a, int b) {\n  // your code here\n}",
        grader: "pattern",
        requiredPatterns: [
          /add\s*\(\s*int\s+\w+\s*,\s*int\s+\w+\s*\)/i,
          /return[^\n;]*\+/i,
        ],
      },
      {
        type: "code-write",
        prompt:
          "Write a function named `isEven` that returns 1 if a number is even, and 0 otherwise.",
        starter: "int isEven(int n) {\n  // your code here\n}",
        grader: "pattern",
        requiredPatterns: [/isEven\s*\(/i, /%\s*2/],
      },
      {
        code: 'printf("%d", 10 % 3);',
        q: "What does this print?",
        options: ["1", "3", "0", "3.33"],
        correct: 0,
      },
    ],
    medium: [
      {
        type: "code-write",
        prompt:
          "Write a function named `reverseString` that reverses a null-terminated string in place.",
        starter: "void reverseString(char *s) {\n  // your code here\n}",
        grader: "pattern",
        requiredPatterns: [/reverseString\s*\(/i, /for\s*\(|while\s*\(/i],
      },
      {
        code: "int a = 5;\nint b = 2;\nprintf(\"%d\", a / b);",
        q: "What does this print?",
        options: ["2", "2.5", "0", "Error"],
        correct: 0,
      },
      {
        type: "code-write",
        prompt:
          "Write a function named `sumArray` that takes an int array and its size, and returns the sum of the elements.",
        starter: "int sumArray(int arr[], int size) {\n  // your code here\n}",
        grader: "pattern",
        requiredPatterns: [
          /sumArray\s*\(\s*int\s*(\*\s*\w+|\w+\s*\[\s*\])\s*,\s*int\s+\w+\s*\)/i,
          /for\s*\(|while\s*\(/i,
          /return/i,
        ],
      },
    ],
    hard: [
      {
        code: "int x = 10;\nint *p = &x;\n*p = 20;\nprintf(\"%d\", x);",
        q: "What does this print?",
        options: ["20", "10", "Error", "The address of x"],
        correct: 0,
      },
      {
        code: "void swap(int *a, int *b) {\n  int t = *a;\n  *a = *b;\n  *b = t;\n}\nint main() {\n  int x = 1, y = 2;\n  swap(&x, &y);\n  printf(\"%d %d\", x, y);\n}",
        q: "What does this print?",
        options: ["2 1", "1 2", "Error", "0 0"],
        correct: 0,
      },
      {
        type: "code-write",
        prompt:
          'Write a function named `fizzBuzz` that takes an int `n` and prints the numbers 1 to `n`, one per line using printf: "Fizz" for multiples of 3, "Buzz" for multiples of 5, "FizzBuzz" for multiples of both.',
        starter: "void fizzBuzz(int n) {\n  // your code here\n}",
        grader: "pattern",
        requiredPatterns: [
          /fizzBuzz\s*\(\s*int\s+\w+\s*\)/i,
          /for\s*\(|while\s*\(/i,
          /%\s*3/,
          /%\s*5/,
          /Fizz/,
          /Buzz/,
          /printf/i,
        ],
      },
    ],
    theory: [
      {
        q: "What is the difference between `malloc` and `calloc` in C?",
        options: [
          "calloc zero-initializes the allocated memory and takes separate count/size arguments, while malloc leaves memory uninitialized and takes a single size argument",
          "malloc is used only for arrays, calloc only for structs",
          "calloc allocates memory on the stack, malloc on the heap",
          "There is no difference; they are aliases",
        ],
        correct: 0,
      },
      {
        q: "What does a segmentation fault usually indicate in a C program?",
        options: [
          "The program tried to access memory it doesn't have permission to access, such as through an invalid or dangling pointer",
          "The compiler ran out of disk space",
          "An integer overflowed its maximum value",
          "A missing semicolon at the end of a statement",
        ],
        correct: 0,
      },
    ],
  },
  HTML: {
    easy: [
      {
        code: "<p>Hello <strong>world</strong></p>",
        q: "Which part of this will render in bold?",
        options: ["world", "Hello", "Hello world", "Neither"],
        correct: 0,
      },
      {
        code: '<img src="cat.jpg">',
        q: "Which attribute is missing that should be added for accessibility?",
        options: ["alt", "title", "width", "loading"],
        correct: 0,
      },
      {
        type: "code-write",
        prompt:
          'Write the HTML for a link that points to https://example.com and has the text "Visit".',
        starter: "<!-- your code here -->",
        note: "This is checked for the required tags and attributes — it isn't rendered.",
        grader: "pattern",
        requiredPatterns: [
          /<a\s[^>]*href\s*=\s*["']https:\/\/example\.com\/?["'][^>]*>\s*Visit\s*<\/a>/i,
        ],
      },
    ],
    medium: [
      {
        code: "<ul>\n  <li>Tea</li>\n  <li>Coffee</li>\n</ul>",
        q: "What does this create?",
        options: [
          "An unordered (bulleted) list",
          "An ordered (numbered) list",
          "A dropdown menu",
          "A table",
        ],
        correct: 0,
      },
      {
        code: '<form action="/submit" method="post">\n  <input type="text" name="username">\n</form>',
        q: "When this form is submitted, how is the data sent?",
        options: [
          "In the HTTP request body, not visible in the URL",
          "Appended to the URL as a query string",
          "Via a cookie only",
          "It is not sent anywhere without JavaScript",
        ],
        correct: 0,
      },
      {
        q: "What is the purpose of the `<head>` element in an HTML document?",
        options: [
          "It holds metadata, the page title, and links to stylesheets/scripts — content not directly shown in the page body",
          "It always displays the page's main heading",
          "It is where all visible text must go",
          "It defines the footer of the page",
        ],
        correct: 0,
      },
    ],
    hard: [
      {
        code: '<div id="box"></div>\n<span id="box"></span>',
        q: "What's wrong with this HTML?",
        options: [
          "Two elements share the same id, which should be unique per page",
          "div and span cannot be siblings",
          "id attributes are not allowed on span",
          "This will cause a syntax error and the page won't load",
        ],
        correct: 0,
      },
      {
        q: "What does the `defer` attribute do on a `<script>` tag?",
        options: [
          "Delays script execution until after the HTML document has been parsed, while still downloading it in parallel",
          "Prevents the script from ever running",
          "Loads the script only on mobile devices",
          "Runs the script before the HTML is parsed",
        ],
        correct: 0,
      },
      {
        type: "code-write",
        prompt:
          'Write a form with a label "Email", a text input with name="email" (linked to the label), and a submit button.',
        starter: "<!-- your code here -->",
        note: "This is checked for the required tags and attributes — it isn't rendered.",
        grader: "pattern",
        requiredPatterns: [
          /<form[\s>]/i,
          /<label[\s>][^]*Email[^]*<\/label>/i,
          /<input[^>]*name\s*=\s*["']email["']/i,
          /<button[^>]*>|<input[^>]*type\s*=\s*["']submit["']/i,
          /<\/form>/i,
        ],
      },
    ],
    theory: [
      {
        q: "What is semantic HTML, and why does it matter?",
        options: [
          "Using elements like <header>, <nav>, <article> that describe their meaning, which helps accessibility tools and search engines understand the page",
          "HTML written using only <div> and <span> tags",
          "A version of HTML that runs faster in the browser",
          "HTML that includes inline CSS styles",
        ],
        correct: 0,
      },
      {
        q: "What is the DOM in the context of a web page?",
        options: [
          "The tree-like, in-memory representation of the page's HTML that JavaScript can read and modify",
          "A file format used to store CSS rules",
          "A server that hosts HTML pages",
          "A security protocol for HTTPS",
        ],
        correct: 0,
      },
    ],
  },
  CSS: {
    easy: [
      {
        code: "p {\n  color: red;\n  font-size: 16px;\n}",
        q: "What will paragraph text look like?",
        options: [
          "Red, 16px",
          "Blue, 16px",
          "Red, 16em",
          "Black, default size",
        ],
        correct: 0,
      },
      {
        code: ".box {\n  margin: 10px;\n  padding: 5px;\n}",
        q: "Which of these creates space INSIDE the element, between its border and content?",
        options: ["padding", "margin", "border", "gap"],
        correct: 0,
      },
      {
        type: "code-write",
        prompt:
          "Write a CSS rule for the class `.card` that sets a white background, 16px of padding and an 8px border radius.",
        starter: "/* your code here */",
        note: "This is checked for the required selectors and properties — it isn't rendered.",
        grader: "pattern",
        requiredPatterns: [
          /\.card\s*\{/i,
          /background(-color)?\s*:\s*(#fff(fff)?|white)/i,
          /padding\s*:\s*16px/i,
          /border-radius\s*:\s*8px/i,
        ],
      },
    ],
    medium: [
      {
        code: '.a { color: red; }\n#b { color: blue; }\np { color: green; }',
        q: 'If a <p id="b" class="a"> element matches all three rules, what color is its text?',
        options: [
          "Blue — the ID selector has higher specificity than the class or element selector",
          "Red — classes always win",
          "Green — the last rule defined always wins",
          "It errors out due to conflicting styles",
        ],
        correct: 0,
      },
      {
        code: ".container {\n  display: flex;\n  justify-content: center;\n}",
        q: "What does `justify-content: center` do to flex items?",
        options: [
          "Centers them along the main axis within the container",
          "Stretches them to fill the container",
          "Centers them vertically only, regardless of flex-direction",
          "Has no visible effect without flex-wrap",
        ],
        correct: 0,
      },
      {
        q: "What is the CSS box model made up of, from innermost to outermost?",
        options: [
          "Content, padding, border, margin",
          "Margin, border, padding, content",
          "Content, margin, padding, border",
          "Border, content, margin, padding",
        ],
        correct: 0,
      },
    ],
    hard: [
      {
        code: ".card {\n  position: relative;\n}\n.badge {\n  position: absolute;\n  top: 0;\n  right: 0;\n}",
        q: "Where is `.badge` positioned relative to?",
        options: [
          "The nearest positioned ancestor, `.card`",
          "The browser viewport, ignoring `.card` entirely",
          "Its own default flow position",
          "The document's <body> element",
        ],
        correct: 0,
      },
      {
        code: "@media (max-width: 600px) {\n  .menu { display: none; }\n}",
        q: "When does `.menu` get hidden?",
        options: [
          "When the viewport width is 600px or narrower",
          "Only on printed pages",
          "When the element itself is exactly 600px wide",
          "Never — media queries only apply to JavaScript",
        ],
        correct: 0,
      },
      {
        type: "code-write",
        prompt:
          "Write CSS that uses flexbox to center a child both horizontally and vertically inside an element with the class `.container`.",
        starter: "/* your code here */",
        note: "This is checked for the required selectors and properties — it isn't rendered.",
        grader: "pattern",
        requiredPatterns: [
          /\.container\s*\{/i,
          /display\s*:\s*flex/i,
          /justify-content\s*:\s*center/i,
          /align-items\s*:\s*center/i,
        ],
      },
    ],
    theory: [
      {
        q: "What does 'specificity' mean in CSS?",
        options: [
          "The rules that determine which CSS declaration applies when multiple rules target the same element, based on selector type",
          "The order in which stylesheets are downloaded",
          "A way to compress CSS files",
          "The browser's default font rendering engine",
        ],
        correct: 0,
      },
      {
        q: "What is the difference between Flexbox and CSS Grid, at a high level?",
        options: [
          "Flexbox is designed for one-dimensional layouts (a row or column); Grid is designed for two-dimensional layouts (rows and columns together)",
          "Flexbox is only for text and Grid is only for images",
          "Grid is deprecated in favor of Flexbox",
          "They cannot be used in the same stylesheet",
        ],
        correct: 0,
      },
    ],
  },
};

module.exports = { CODE_QUESTION_BANK };
