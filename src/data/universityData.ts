import type { UniTimetableSlot, UniYear } from '../types/phoenix';

export interface UkhModule {
  id: string;
  year: UniYear;
  semester: 1 | 2;
  title: string;
  topics: string[];
}

export const UKH_YEAR_ORDER: UniYear[] = ['UG-1', 'UG-2', 'UG-3', 'UG-4'];

export const UKH_YEAR_WEIGHTS: Record<UniYear, number> = {
  'UG-1': 0.1,
  'UG-2': 0.2,
  'UG-3': 0.3,
  'UG-4': 0.4,
};

export const UKH_CS_AI_CURRICULUM: UkhModule[] = [
  // UG-1 · Semester 1
  {
    id: 'ukh-ug1-s1-pst',
    year: 'UG-1',
    semester: 1,
    title: 'CSE102 · Problem Solving Techniques',
    topics: ['Algorithms', 'Flowcharts & Pseudocode', 'Python Basics', 'Computational Thinking'],
  },
  {
    id: 'ukh-ug1-s1-cfdl',
    year: 'UG-1',
    semester: 1,
    title: 'CSE109 · Computer Fundamentals & Digital Logic',
    topics: ['Boolean Algebra', 'Logic Gates', 'Combinational & Sequential Circuits', 'Binary Arithmetic'],
  },
  {
    id: 'ukh-ug1-s1-emai',
    year: 'UG-1',
    semester: 1,
    title: 'MAT119 · Mathematics for AI',
    topics: ['Calculus', 'Derivatives & Gradients', 'Optimization Foundations', 'Multivariable Functions'],
  },
  {
    id: 'ukh-ug1-s1-eng1',
    year: 'UG-1',
    semester: 1,
    title: 'ENG103 · Public Speaking',
    topics: ['Speech Delivery', 'Persuasive Structure', 'Audience Engagement', 'Academic Presentations'],
  },

  // UG-1 · Semester 2
  {
    id: 'ukh-ug1-s2-dm',
    year: 'UG-1',
    semester: 2,
    title: 'Discrete Mathematics',
    topics: ['Propositional Logic', 'Sets & Relations', 'Graph Theory', 'Combinatorics & Proofs'],
  },
  {
    id: 'ukh-ug1-s2-pop',
    year: 'UG-1',
    semester: 2,
    title: 'Principles of Programming',
    topics: ['Python & C Foundations', 'Control Flow & Functions', 'Data Types & Recursion', 'Testing'],
  },
  {
    id: 'ukh-ug1-s2-la',
    year: 'UG-1',
    semester: 2,
    title: 'Linear Algebra',
    topics: ['Vectors & Matrices', 'Linear Transformations', 'Eigenvalues & SVD', 'Vector Spaces'],
  },
  {
    id: 'ukh-ug1-s2-eng2',
    year: 'UG-1',
    semester: 2,
    title: 'English Composition II',
    topics: ['Research Writing', 'Argumentation', 'Citation & Technical Reports'],
  },

  // UG-2 · Semester 1
  {
    id: 'ukh-ug2-s1-oop',
    year: 'UG-2',
    semester: 1,
    title: 'Object-Oriented Programming',
    topics: ['Classes & Inheritance', 'Polymorphism', 'Design Patterns', 'Clean Architecture'],
  },
  {
    id: 'ukh-ug2-s1-probstat',
    year: 'UG-2',
    semester: 1,
    title: 'Probability & Statistics',
    topics: ['Probability Distributions', 'Bayes Theorem', 'Hypothesis Testing', 'Statistical Inference'],
  },
  {
    id: 'ukh-ug2-s1-db',
    year: 'UG-2',
    semester: 1,
    title: 'Principles of Database Systems',
    topics: ['Relational Algebra', 'SQL', 'Normalization', 'Transactions & Indexing'],
  },
  {
    id: 'ukh-ug2-s1-sysadmin',
    year: 'UG-2',
    semester: 1,
    title: 'System Administration',
    topics: ['Linux CLI', 'Permissions & Processes', 'Bash Scripting', 'Networking & Services'],
  },

  // UG-2 · Semester 2
  {
    id: 'ukh-ug2-s2-introai',
    year: 'UG-2',
    semester: 2,
    title: 'Introduction to Artificial Intelligence',
    topics: ['Search & Heuristics', 'Knowledge Representation', 'Constraint Satisfaction', 'Intelligent Agents'],
  },
  {
    id: 'ukh-ug2-s2-cao',
    year: 'UG-2',
    semester: 2,
    title: 'Computer Architecture and Organisation',
    topics: ['CPU Datapath', 'Instruction Sets & Assembly', 'Memory Hierarchy & Cache', 'Pipelining'],
  },
  {
    id: 'ukh-ug2-s2-web',
    year: 'UG-2',
    semester: 2,
    title: 'Web Development',
    topics: ['HTML/CSS/TypeScript', 'React & Frontend', 'REST APIs', 'Authentication & Deployment'],
  },
  {
    id: 'ukh-ug2-s2-dsa',
    year: 'UG-2',
    semester: 2,
    title: 'Data Structures and Algorithms',
    topics: ['Trees & Graphs', 'Dynamic Programming', 'Sorting & Hashing', 'Asymptotic Complexity'],
  },

  // UG-3 · Semester 1
  {
    id: 'ukh-ug3-s1-ml',
    year: 'UG-3',
    semester: 1,
    title: 'Machine Learning',
    topics: ['Supervised & Unsupervised Learning', 'Regression & Trees', 'Regularization', 'Model Evaluation'],
  },
  {
    id: 'ukh-ug3-s1-aiethics',
    year: 'UG-3',
    semester: 1,
    title: 'AI Ethics and Responsible AI',
    topics: ['Fairness & Bias', 'AI Safety & Alignment', 'Governance & Privacy', 'Explainability'],
  },
  {
    id: 'ukh-ug3-s1-advprog',
    year: 'UG-3',
    semester: 1,
    title: 'Advanced Programming',
    topics: ['Concurrency', 'Generics & Functional Patterns', 'Automated Testing', 'Systems Design'],
  },
  {
    id: 'ukh-ug3-s1-os',
    year: 'UG-3',
    semester: 1,
    title: 'Operating System',
    topics: ['Processes & Threads', 'CPU Scheduling', 'Virtual Memory', 'File Systems & Deadlocks'],
  },
  {
    id: 'ukh-ug3-s1-sea',
    year: 'UG-3',
    semester: 1,
    title: 'Software Engineering and Analysis',
    topics: ['SDLC & Agile', 'Requirements Modeling', 'Testing & CI/CD', 'Software Architecture'],
  },

  // UG-3 · Semester 2
  {
    id: 'ukh-ug3-s2-dl',
    year: 'UG-3',
    semester: 2,
    title: 'Deep Learning',
    topics: ['Backpropagation', 'CNNs & Transformers', 'PyTorch', 'Training Stability'],
  },
  {
    id: 'ukh-ug3-s2-dsv',
    year: 'UG-3',
    semester: 2,
    title: 'Data Science and Visualization',
    topics: ['Pandas & Data Wrangling', 'Exploratory Analysis', 'Visual Storytelling', 'Dashboards'],
  },
  {
    id: 'ukh-ug3-s2-mobile',
    year: 'UG-3',
    semester: 2,
    title: 'Mobile App Development',
    topics: ['Cross-Platform UI', 'State & Storage', 'Device APIs', 'App Security'],
  },
  {
    id: 'ukh-ug3-s2-mlops',
    year: 'UG-3',
    semester: 2,
    title: 'AI Web Systems and MLOps',
    topics: ['Model Serving', 'Containers & CI/CD', 'Monitoring & Drift', 'LLM APIs'],
  },

  // UG-4 · Semester 1
  {
    id: 'ukh-ug4-s1-gp1',
    year: 'UG-4',
    semester: 1,
    title: 'Graduation Project I (AI-focused)',
    topics: ['Research Proposal', 'Literature Review', 'Dataset & Baseline Design'],
  },
  {
    id: 'ukh-ug4-s1-cv',
    year: 'UG-4',
    semester: 1,
    title: 'Computer Vision',
    topics: ['Image Filtering', 'Object Detection', 'Segmentation', 'Vision Transformers'],
  },
  {
    id: 'ukh-ug4-s1-cyber',
    year: 'UG-4',
    semester: 1,
    title: 'Data and Cyber Security',
    topics: ['Cryptography', 'Network Defense', 'AppSec & Threat Modeling', 'SOC & Incident Response'],
  },
  {
    id: 'ukh-ug4-s1-net',
    year: 'UG-4',
    semester: 1,
    title: 'Computer Networks',
    topics: ['TCP/IP Stack', 'Routing & Switching', 'DNS/HTTP/TLS', 'Packet Analysis'],
  },

  // UG-4 · Semester 2
  {
    id: 'ukh-ug4-s2-gp2',
    year: 'UG-4',
    semester: 2,
    title: 'Graduation Project II (AI-focused)',
    topics: ['Implementation & Evaluation', 'Thesis Writing', 'Capstone Defense'],
  },
  {
    id: 'ukh-ug4-s2-nlp',
    year: 'UG-4',
    semester: 2,
    title: 'Natural Language Processing',
    topics: ['Tokenization & Embeddings', 'LLMs & Fine-Tuning', 'RAG Systems', 'Evaluation'],
  },
  {
    id: 'ukh-ug4-s2-distcloud',
    year: 'UG-4',
    semester: 2,
    title: 'Distributed Systems and Cloud Computing',
    topics: ['Consensus & Replication', 'Microservices', 'Kubernetes & Cloud Security', 'Fault Tolerance'],
  },
  {
    id: 'ukh-ug4-s2-optai',
    year: 'UG-4',
    semester: 2,
    title: 'Optimization Algorithms in AI',
    topics: ['Convex Optimization', 'Gradient Methods', 'Evolutionary & Metaheuristics', 'Hyperparameter Search'],
  },
];

export function getModulesForTerm(year: UniYear, semester: 1 | 2): UkhModule[] {
  return UKH_CS_AI_CURRICULUM.filter((m) => m.year === year && m.semester === semester);
}

export const UKH_UG1_G2_DEFAULT_TIMETABLE: UniTimetableSlot[] = [
  {
    id: 'ukh-g2-sat-cse109',
    day: 'Sat',
    startTime: '11:00',
    endTime: '12:30',
    moduleTitle: 'CSE109 · Computer Fundamentals & Digital Logic',
    room: 'T24',
    kind: 'lecture',
  },
  {
    id: 'ukh-g2-sat-eng103',
    day: 'Sat',
    startTime: '13:00',
    endTime: '14:30',
    moduleTitle: 'ENG103 · Public Speaking',
    room: 'S15',
    kind: 'lecture',
  },
  {
    id: 'ukh-g2-mon-cse109',
    day: 'Mon',
    startTime: '09:00',
    endTime: '10:30',
    moduleTitle: 'CSE109 · Computer Fundamentals & Digital Logic',
    room: 'F11',
    kind: 'lecture',
  },
  {
    id: 'ukh-g2-mon-mat119',
    day: 'Mon',
    startTime: '11:00',
    endTime: '12:30',
    moduleTitle: 'MAT119 · Mathematics for AI',
    room: 'F16',
    kind: 'lecture',
  },
  {
    id: 'ukh-g2-mon-cse102',
    day: 'Mon',
    startTime: '13:00',
    endTime: '14:30',
    moduleTitle: 'CSE102 · Problem Solving Techniques',
    room: 'F23',
    kind: 'lecture',
  },
  {
    id: 'ukh-g2-mon-eng103',
    day: 'Mon',
    startTime: '15:00',
    endTime: '16:30',
    moduleTitle: 'ENG103 · Public Speaking',
    room: 'S15',
    kind: 'lecture',
  },
  {
    id: 'ukh-g2-tue-mat119',
    day: 'Tue',
    startTime: '11:00',
    endTime: '12:30',
    moduleTitle: 'MAT119 · Mathematics for AI',
    room: 'W8',
    kind: 'lecture',
  },
  {
    id: 'ukh-g2-tue-cse102',
    day: 'Tue',
    startTime: '13:00',
    endTime: '14:30',
    moduleTitle: 'CSE102 · Problem Solving Techniques',
    room: 'G15',
    kind: 'lecture',
  },
];

export interface UkhCalendarEntry {
  id: string;
  date: string;
  endDate?: string;
  title: string;
  category: 'academic' | 'exam' | 'holiday' | 'results';
}

export const UKH_ACADEMIC_CALENDAR_2026_2027: UkhCalendarEntry[] = [
  {
    id: 'ukh-26-sem1-current',
    date: '2026-09-27',
    title: 'Sem 1 Begins (Current Students)',
    category: 'academic',
  },
  {
    id: 'ukh-26-sem1-new',
    date: '2026-10-11',
    title: 'Sem 1 Begins (New Students)',
    category: 'academic',
  },
  {
    id: 'ukh-26-christmas',
    date: '2026-12-25',
    title: 'Christmas Day',
    category: 'holiday',
  },
  {
    id: 'ukh-26-winter-leave',
    date: '2026-12-27',
    endDate: '2026-12-31',
    title: 'UKH Winter Block Leave',
    category: 'holiday',
  },
  {
    id: 'ukh-27-newyear',
    date: '2027-01-01',
    title: "New Year's Day",
    category: 'holiday',
  },
  {
    id: 'ukh-27-sem1-review',
    date: '2027-01-03',
    endDate: '2027-01-07',
    title: 'Sem 1 Review Week',
    category: 'academic',
  },
  {
    id: 'ukh-27-sem1-exams',
    date: '2027-01-10',
    endDate: '2027-01-21',
    title: 'Sem 1 Final Exams',
    category: 'exam',
  },
  {
    id: 'ukh-27-sem2-begins',
    date: '2027-02-07',
    title: 'Sem 2 Begins',
    category: 'academic',
  },
  {
    id: 'ukh-27-sem1-results',
    date: '2027-02-11',
    title: 'Sem 1 Results Release',
    category: 'results',
  },
  {
    id: 'ukh-27-resit-exams',
    date: '2027-02-28',
    endDate: '2027-03-04',
    title: 'Mid-Year Re-sit Exams',
    category: 'exam',
  },
  {
    id: 'ukh-27-uprising',
    date: '2027-03-05',
    title: 'Uprising Day',
    category: 'holiday',
  },
  {
    id: 'ukh-27-eid-fitr',
    date: '2027-03-08',
    endDate: '2027-03-10',
    title: 'Eid Al-Fitr (est.)',
    category: 'holiday',
  },
  {
    id: 'ukh-27-mar11',
    date: '2027-03-11',
    title: '11-Mar Agreement Day',
    category: 'holiday',
  },
  {
    id: 'ukh-27-barzani',
    date: '2027-03-14',
    title: 'Mustafa Barzani Birthday',
    category: 'holiday',
  },
  {
    id: 'ukh-27-nawroz',
    date: '2027-03-21',
    endDate: '2027-03-23',
    title: 'Nawroz (Kurdish New Year)',
    category: 'holiday',
  },
  {
    id: 'ukh-27-labour',
    date: '2027-05-01',
    title: 'Labour Day',
    category: 'holiday',
  },
  {
    id: 'ukh-27-eid-adha',
    date: '2027-05-16',
    endDate: '2027-05-19',
    title: 'Eid Al-Adha (est.)',
    category: 'holiday',
  },
  {
    id: 'ukh-27-sem2-review',
    date: '2027-05-30',
    endDate: '2027-06-01',
    title: 'Sem 2 Review Days',
    category: 'academic',
  },
  {
    id: 'ukh-27-sem2-exams',
    date: '2027-06-02',
    endDate: '2027-06-17',
    title: 'Sem 2 Final Exams',
    category: 'exam',
  },
  {
    id: 'ukh-27-sem2-results',
    date: '2027-07-07',
    title: 'Sem 2 Results Release',
    category: 'results',
  },
];

export function getUkhGradeBand(pct: number): {
  label: string;
  color: string;
  passing: boolean;
} {
  if (pct >= 90) {
    return { label: 'Excellent', color: '#34d399', passing: true };
  }
  if (pct >= 80) {
    return { label: 'Very Good', color: '#2dd4bf', passing: true };
  }
  if (pct >= 70) {
    return { label: 'Good', color: '#38bdf8', passing: true };
  }
  if (pct >= 60) {
    return { label: 'Medium', color: '#fbbf24', passing: true };
  }
  return { label: 'Fail', color: '#f87171', passing: false };
}

export interface UniSubjectBooster {
  id: string;
  title: string;
  provider: string;
  url: string;
  matchedTopics: string[];
  note: string;
}

export const UNI_SUBJECT_BOOSTERS: UniSubjectBooster[] = [
  {
    id: 'booster-cs50x',
    title: 'CS50x: Introduction to Computer Science',
    provider: 'Harvard University',
    url: 'https://cs50.harvard.edu/x/',
    matchedTopics: [
      'CSE102 · Problem Solving Techniques',
      'Principles of Programming',
      'Data Structures and Algorithms',
      'Web Development',
    ],
    note: 'Builds rock-solid C, memory, Python, SQL, and web fundamentals from week 0.',
  },
  {
    id: 'booster-cs50p',
    title: "CS50P: CS50's Introduction to Programming with Python",
    provider: 'Harvard University',
    url: 'https://cs50.harvard.edu/python/',
    matchedTopics: ['CSE102 · Problem Solving Techniques', 'Principles of Programming', 'Object-Oriented Programming'],
    note: 'Hands-on Python drills covering exceptions, unit tests, regex, and OOP.',
  },
  {
    id: 'booster-mit6006',
    title: 'MIT 6.006: Introduction to Algorithms',
    provider: 'MIT OpenCourseWare',
    url: 'https://ocw.mit.edu/courses/6-006-introduction-to-algorithms-spring-2020/',
    matchedTopics: ['Data Structures and Algorithms', 'Discrete Mathematics', 'Optimization Algorithms in AI'],
    note: 'Rigorous proofs and Python implementations for graphs, shortest paths, and dynamic programming.',
  },
  {
    id: 'booster-neetcode150',
    title: 'NeetCode 150',
    provider: 'NeetCode',
    url: 'https://neetcode.io/practice',
    matchedTopics: ['Data Structures and Algorithms', 'CSE102 · Problem Solving Techniques', 'Advanced Programming'],
    note: 'Curated pattern-by-pattern coding interview and algorithmic mastery roadmap.',
  },
  {
    id: 'booster-3b1b-linalg',
    title: '3Blue1Brown: Essence of Linear Algebra',
    provider: '3Blue1Brown',
    url: 'https://www.3blue1brown.com/topics/linear-algebra',
    matchedTopics: ['Linear Algebra', 'Machine Learning', 'Deep Learning', 'Computer Vision'],
    note: 'Geometric intuition for matrices, determinants, eigenvectors, and transformations.',
  },
  {
    id: 'booster-3b1b-calc',
    title: '3Blue1Brown: Essence of Calculus',
    provider: '3Blue1Brown',
    url: 'https://www.3blue1brown.com/topics/calculus',
    matchedTopics: ['MAT119 · Mathematics for AI', 'Optimization Algorithms in AI', 'Deep Learning'],
    note: 'Visual clarity on derivatives, chain rule, and multivariable gradients.',
  },
  {
    id: 'booster-statquest',
    title: 'StatQuest with Josh Starmer',
    provider: 'StatQuest',
    url: 'https://statquest.org/',
    matchedTopics: ['Probability & Statistics', 'Machine Learning', 'Data Science and Visualization'],
    note: 'Crystal-clear step-by-step breakdowns of distributions, p-values, trees, and ML math.',
  },
  {
    id: 'booster-karpathy-z2h',
    title: 'Neural Networks: Zero to Hero',
    provider: 'Andrej Karpathy',
    url: 'https://karpathy.ai/zero-to-hero.html',
    matchedTopics: ['Deep Learning', 'Natural Language Processing', 'Introduction to Artificial Intelligence'],
    note: 'Build micrograd, makemore, and a GPT transformer from scratch in pure Python & PyTorch.',
  },
  {
    id: 'booster-hf-learn',
    title: 'Hugging Face Learn (NLP, Agents & Deep RL)',
    provider: 'Hugging Face',
    url: 'https://huggingface.co/learn',
    matchedTopics: ['Natural Language Processing', 'AI Web Systems and MLOps', 'Deep Learning'],
    note: 'Practical transformer fine-tuning, tokenizers, evaluation, and agentic tool workflows.',
  },
  {
    id: 'booster-cmu15445',
    title: 'CMU 15-445/645: Database Systems',
    provider: 'Carnegie Mellon University',
    url: 'https://15445.courses.cs.cmu.edu/',
    matchedTopics: ['Principles of Database Systems', 'Distributed Systems and Cloud Computing'],
    note: 'Deep dive into B+ trees, buffer pools, query optimization, and concurrency control.',
  },
  {
    id: 'booster-ostep',
    title: 'Operating Systems: Three Easy Pieces (OSTEP)',
    provider: 'Remzi & Andrea Arpaci-Dusseau',
    url: 'https://pages.cs.wisc.edu/~remzi/OSTEP/',
    matchedTopics: ['Operating System', 'System Administration', 'Advanced Programming'],
    note: 'Gold-standard textbook on virtualization, concurrency, locks, and persistence.',
  },
  {
    id: 'booster-nand2tetris',
    title: 'Nand2Tetris (From Nand to Tetris)',
    provider: 'Nisan & Schocken',
    url: 'https://www.nand2tetris.org/',
    matchedTopics: [
      'CSE109 · Computer Fundamentals & Digital Logic',
      'Computer Architecture and Organisation',
      'Operating System',
    ],
    note: 'Construct a working 16-bit computer from NAND gates up through assembler, VM, and OS.',
  },
  {
    id: 'booster-fullstackopen',
    title: 'Full Stack Open',
    provider: 'University of Helsinki',
    url: 'https://fullstackopen.com/en/',
    matchedTopics: ['Web Development', 'Software Engineering and Analysis', 'AI Web Systems and MLOps'],
    note: 'Modern TypeScript, React, Node, GraphQL, testing, and containerized CI/CD.',
  },
];

export interface AiSecOpsResource {
  id: string;
  title: string;
  provider: string;
  url: string;
  note: string;
}

export interface AiSecOpsStage {
  id: string;
  stageNumber: 1 | 2 | 3 | 4;
  title: string;
  summary: string;
  resources: AiSecOpsResource[];
}

export const AI_SECOPS_ROADMAP: AiSecOpsStage[] = [
  {
    id: 'secops-stage-1-foundations',
    stageNumber: 1,
    title: 'Foundations',
    summary: 'Linux fluency, shell tooling, Git workflows, and TCP/IP networking fundamentals.',
    resources: [
      {
        id: 'sec-otw-bandit',
        title: 'OverTheWire Bandit',
        provider: 'OverTheWire',
        url: 'https://overthewire.org/wargames/bandit/',
        note: '34-level SSH wargame building daily Linux CLI, permissions, and file forensics reflexes.',
      },
      {
        id: 'sec-mit-missing-2026',
        title: 'MIT Missing Semester 2026',
        provider: 'MIT CSAIL',
        url: 'https://missing.csail.mit.edu/',
        note: 'Shell scripting, tmux, Git internals, debugging, and developer security hygiene.',
      },
      {
        id: 'sec-messer-netplus',
        title: 'Professor Messer Network+ N10-009',
        provider: 'Professor Messer',
        url: 'https://www.professormesser.com/network-plus/n10-009/n10-009-video/n10-009-training-course/',
        note: 'Free complete N10-009 course covering OSI layers, subnetting, DNS, VPNs, and packet flow.',
      },
    ],
  },
  {
    id: 'secops-stage-2-secplus',
    stageNumber: 2,
    title: 'CompTIA Security+ (SY0-801 / 701)',
    summary: 'Core security architecture, IAM, cryptography, threat landscape, and security operations.',
    resources: [
      {
        id: 'sec-messer-secplus',
        title: 'Professor Messer Security+ SY0-701 / SY0-801',
        provider: 'Professor Messer',
        url: 'https://www.professormesser.com/security-plus/sy0-701/sy0-701-video/sy0-701-comptia-security-plus-course/',
        note: 'Complete exam-aligned video training for Security+ domains, governance, and SOC operations.',
      },
      {
        id: 'sec-cs50-cyber',
        title: 'CS50 Cybersecurity',
        provider: 'Harvard University',
        url: 'https://cs50.harvard.edu/cybersecurity/',
        note: 'Practical threat modeling across accounts, data, systems, and software supply chains.',
      },
    ],
  },
  {
    id: 'secops-stage-3-blueteam',
    stageNumber: 3,
    title: 'Blue Team & SOC Labs',
    summary: 'SIEM engineering, Sigma detection rules, incident triage, and web attack mechanics.',
    resources: [
      {
        id: 'sec-thm-socl1',
        title: 'TryHackMe SOC Level 1',
        provider: 'TryHackMe',
        url: 'https://tryhackme.com/path/outline/soclevel1',
        note: 'Guided defensive path covering Cyber Defense frameworks, SIEM triage, and phishing analysis.',
      },
      {
        id: 'sec-letsdefend',
        title: 'LetsDefend',
        provider: 'LetsDefend',
        url: 'https://app.letsdefend.io/',
        note: 'Simulated SOC alert queue with real endpoint logs, playbooks, and incident escalation drills.',
      },
      {
        id: 'sec-wazuh-sigma',
        title: 'Wazuh SIEM & SigmaHQ',
        provider: 'Wazuh & SigmaHQ',
        url: 'https://documentation.wazuh.com/',
        note: 'Open-source XDR/SIEM deployment paired with vendor-agnostic Sigma detection rules.',
      },
      {
        id: 'sec-portswigger',
        title: 'PortSwigger Web Security',
        provider: 'PortSwigger Web Security Academy',
        url: 'https://portswigger.net/web-security',
        note: 'Hands-on labs for SQLi, XSS, SSRF, auth bypass, and API exploitation.',
      },
    ],
  },
  {
    id: 'secops-stage-4-aisecops',
    stageNumber: 4,
    title: 'AI SecOps & LLM Security',
    summary: 'Adversarial ML, prompt-injection defense, agentic threat rules, and automated red-teaming.',
    resources: [
      {
        id: 'sec-owasp-llm-2026',
        title: 'OWASP Top 10 for LLM & Agentic 2026',
        provider: 'OWASP GenAI Security Project',
        url: 'https://genai.owasp.org/llm-top-10/',
        note: 'Canonical threat taxonomy for prompt injection, excessive agency, RAG poisoning, and output handling.',
      },
      {
        id: 'sec-mitre-atlas',
        title: 'MITRE ATLAS',
        provider: 'MITRE',
        url: 'https://atlas.mitre.org/',
        note: 'Adversarial Threat Landscape for Artificial-Intelligence Systems tactics and techniques matrix.',
      },
      {
        id: 'sec-thm-aisec',
        title: 'TryHackMe AI Security Path',
        provider: 'TryHackMe',
        url: 'https://tryhackme.com/',
        note: 'Interactive labs exploiting and defending LLM applications, RAG pipelines, and AI agents.',
      },
      {
        id: 'sec-lakera-breaker',
        title: 'Lakera Agent Breaker',
        provider: 'Lakera',
        url: 'https://www.lakera.ai/gandalf',
        note: 'Interactive prompt-injection & agent-hijacking challenges to build attacker intuition.',
      },
      {
        id: 'sec-nvidia-garak-nemo',
        title: 'NVIDIA Garak & NeMo Guardrails',
        provider: 'NVIDIA',
        url: 'https://github.com/NVIDIA/garak',
        note: 'Automated LLM vulnerability scanner (Garak) paired with programmable runtime guardrails.',
      },
      {
        id: 'sec-ms-pyrit',
        title: 'Microsoft PyRIT',
        provider: 'Microsoft AI Red Team',
        url: 'https://github.com/Azure/PyRIT',
        note: 'Python Risk Identification Tool for multi-turn automated red-teaming of generative AI.',
      },
      {
        id: 'sec-atr',
        title: 'Agent Threat Rules (ATR)',
        provider: 'Agent Threat Rule Project',
        url: 'https://github.com/Agent-Threat-Rule/agent-threat-rules',
        note: 'Sigma-style YAML detection rules targeting MCP tool abuse, prompt injection, and agent drift.',
      },
    ],
  },
];

export interface AiSecOpsPortfolioProject {
  id: string;
  title: string;
  yearTarget: UniYear;
  stack: string[];
  summary: string;
  proves: string;
}

export const AI_SECOPS_PORTFOLIO_PROJECTS: AiSecOpsPortfolioProject[] = [
  {
    id: 'proj-logsentinel-py',
    title: 'LogSentinel-Py',
    yearTarget: 'UG-1',
    stack: ['Python', 'Regex', 'JSONL', 'Pytest', 'Linux Syslog'],
    summary:
      'Lightweight Python CLI & daemon that parses SSH/auth and web access logs, flags brute-force or anomalous bursts, and emits structured JSON alerts.',
    proves: 'Clean Python engineering, Linux log fluency, and deterministic detection logic with unit tests.',
  },
  {
    id: 'proj-wazuh-homesoc',
    title: 'Wazuh-HomeSOC',
    yearTarget: 'UG-2',
    stack: ['Docker', 'Wazuh SIEM', 'Sysmon', 'Sigma Rules', 'Bash'],
    summary:
      'Reproducible Dockerized home SOC lab ingesting Linux/Windows telemetry, translating Sigma rules to Wazuh decoders, and documenting triage playbooks.',
    proves: 'Real blue-team SIEM deployment, log pipeline engineering, and detection-as-code discipline.',
  },
  {
    id: 'proj-rag-guard',
    title: 'RAG-Guard',
    yearTarget: 'UG-3',
    stack: ['Python', 'FastAPI', 'NeMo Guardrails', 'Vector DB', 'OWASP LLM'],
    summary:
      'Input/retrieval security proxy that scans retrieved chunks for indirect prompt injection, PII leakage, and policy violations before reaching the LLM.',
    proves: 'Applied AI security engineering bridging RAG pipelines with runtime guardrail enforcement.',
  },
  {
    id: 'proj-llm-redteam-harness',
    title: 'LLM-RedTeam-Harness',
    yearTarget: 'UG-3',
    stack: ['Python', 'NVIDIA Garak', 'Microsoft PyRIT', 'MITRE ATLAS', 'GitHub Actions'],
    summary:
      'CI-ready adversarial evaluation harness running Garak and PyRIT multi-turn probes against local or API models and outputting MITRE ATLAS scorecards.',
    proves: 'Automated AI red-teaming, reproducible vulnerability benchmarking, and DevSecOps integration.',
  },
  {
    id: 'proj-agentic-soc-copilot',
    title: 'Agentic-SOC-Copilot',
    yearTarget: 'UG-4',
    stack: ['TypeScript / Python', 'Agent Threat Rules (ATR)', 'Wazuh API', 'Tool Sandboxing'],
    summary:
      'Least-privilege SOC triage agent that correlates SIEM alerts, queries enrichment APIs under strict ATR guardrails, and logs auditable analyst briefs.',
    proves: 'Senior-level AI SecOps architecture combining agentic automation with verifiable security controls.',
  },
];
