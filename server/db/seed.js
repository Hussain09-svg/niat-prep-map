import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { getDb } from './index.js';

export async function seedDatabaseIfEmpty() {
  const db = getDb();
  const existingSem = await db.get('SELECT COUNT(*) AS count FROM semesters');
  if (existingSem && Number(existingSem.count) > 0) {
    return;
  }

  console.log('Seeding NIAT Prep-map B.Tech CSE (Sem 1–8) dataset...');

  await db.transaction(async (tx) => {
    // 1. Optionally seed initial admin only when explicitly supplied via environment variables
    const targetDate = new Date(Date.now() + 18 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    let adminId = null;

    if (config.adminEmail && config.adminPassword) {
      const adminHash = bcrypt.hashSync(config.adminPassword, 10);
      const adminRes = await tx.run(
        `INSERT INTO users (name, email, password_hash, role, selected_semester, exam_target_date)
         VALUES (?, ?, ?, 'admin', 3, ?)`,
        ['Exam Cell Admin', config.adminEmail.toLowerCase(), adminHash, targetDate]
      );
      adminId = Number(adminRes.lastInsertRowid);
    }

    const studentId = null;

    // 2. Seed Semesters 1..8
    const semesters = [
      [1, 'Semester 1', 'Sem 1', 'Foundational Engineering Mathematics, Programming in C & Applied Sciences'],
      [2, 'Semester 2', 'Sem 2', 'Linear Algebra, Digital Logic, Object-Oriented Programming & Electronics'],
      [3, 'Semester 3', 'Sem 3', 'Data Structures & Algorithms, Discrete Mathematics & Computer Organization'],
      [4, 'Semester 4', 'Sem 4', 'Operating Systems, DBMS & Design and Analysis of Algorithms'],
      [5, 'Semester 5', 'Sem 5', 'Computer Networks, Theory of Computation & Software Engineering'],
      [6, 'Semester 6', 'Sem 6', 'Compiler Design, Machine Learning & Full-Stack Web Engineering'],
      [7, 'Semester 7', 'Sem 7', 'Distributed Systems, Cloud Computing & Information Security'],
      [8, 'Semester 8', 'Sem 8', 'Deep Learning, Big Data Analytics & Capstone Engineering'],
    ];

    for (const sem of semesters) {
      await tx.run('INSERT INTO semesters (id, name, short_name, description) VALUES (?, ?, ?, ?)', sem);
    }

    // 3. Seed Subjects across Sem 1..8
    const subjectsData = [
      // Sem 1
      { sem: 1, code: 'CS101', name: 'Programming in C & Problem Solving', credits: 4, daysAhead: 14 },
      { sem: 1, code: 'MA101', name: 'Engineering Mathematics I (Calculus & Matrices)', credits: 4, daysAhead: 17 },
      { sem: 1, code: 'PH101', name: 'Engineering Physics & Semiconductors', credits: 3, daysAhead: 21 },
      // Sem 2
      { sem: 2, code: 'MA201', name: 'Engineering Mathematics II (ODE & Transforms)', credits: 4, daysAhead: 15 },
      { sem: 2, code: 'CS201', name: 'Object-Oriented Programming with C++', credits: 4, daysAhead: 19 },
      { sem: 2, code: 'EC202', name: 'Digital Logic & Switching Theory', credits: 3, daysAhead: 23 },
      // Sem 3
      { sem: 3, code: 'CS301', name: 'Data Structures & Algorithms', credits: 4, daysAhead: 12 },
      { sem: 3, code: 'MA301', name: 'Discrete Mathematics & Graph Theory', credits: 4, daysAhead: 16 },
      { sem: 3, code: 'CS302', name: 'Computer Organization & Architecture', credits: 3, daysAhead: 20 },
      // Sem 4
      { sem: 4, code: 'CS401', name: 'Operating Systems', credits: 4, daysAhead: 13 },
      { sem: 4, code: 'CS402', name: 'Database Management Systems', credits: 4, daysAhead: 18 },
      { sem: 4, code: 'CS403', name: 'Design & Analysis of Algorithms', credits: 4, daysAhead: 22 },
      // Sem 5
      { sem: 5, code: 'CS501', name: 'Computer Networks', credits: 4, daysAhead: 11 },
      { sem: 5, code: 'CS502', name: 'Theory of Computation', credits: 4, daysAhead: 15 },
      { sem: 5, code: 'CS503', name: 'Software Engineering & Agile Systems', credits: 3, daysAhead: 19 },
      // Sem 6
      { sem: 6, code: 'CS601', name: 'Compiler Design', credits: 4, daysAhead: 14 },
      { sem: 6, code: 'CS602', name: 'Machine Learning & Pattern Recognition', credits: 4, daysAhead: 18 },
      { sem: 6, code: 'CS603', name: 'Modern Web & API Engineering', credits: 3, daysAhead: 21 },
      // Sem 7
      { sem: 7, code: 'CS701', name: 'Distributed Systems', credits: 4, daysAhead: 16 },
      { sem: 7, code: 'CS702', name: 'Cloud Computing & Microservices', credits: 3, daysAhead: 20 },
      { sem: 7, code: 'CS703', name: 'Cryptography & Network Security', credits: 4, daysAhead: 24 },
      // Sem 8
      { sem: 8, code: 'CS801', name: 'Deep Learning & Neural Architectures', credits: 4, daysAhead: 15 },
      { sem: 8, code: 'CS802', name: 'Big Data Analytics & Spark', credits: 3, daysAhead: 19 },
    ];

    const subjectMap = new Map();
    for (const s of subjectsData) {
      const examDate = new Date(Date.now() + s.daysAhead * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const res = await tx.run(
        'INSERT INTO subjects (semester_id, code, name, credits, exam_date) VALUES (?, ?, ?, ?, ?)',
        [s.sem, s.code, s.name, s.credits, examDate]
      );
      subjectMap.set(s.code, { id: Number(res.lastInsertRowid), ...s });
    }

    const papersWithQuestions = [
      {
        code: 'CS301',
        title: 'CS301 Data Structures & Algorithms — End-Sem 2025',
        year: 2025,
        examType: 'End-Sem',
        duration: 180,
        totalMarks: 70,
        questions: [
          {
            num: 'Q1',
            text: 'Compare the time and space complexities of Quick Sort, Merge Sort, and Heap Sort in best, average, and worst cases. Why is Quick Sort preferred in practice despite its O(n^2) worst case?',
            subParts: ['(a) Derive recurrence relation for Merge Sort', '(b) Explain median-of-three pivot selection'],
            marks: 5,
            difficulty: 'Easy',
            topic: 'Sorting & Complexity',
            starred: 1,
            freq: 5,
            freqLabel: 'Asked 5x',
            hint: 'Compare O(n log n) bounds, cache locality, in-place behavior, and randomized/median-of-3 pivot.',
          },
          {
            num: 'Q2',
            text: 'Convert the infix expression A + B * (C ^ D - E) ^ (F + G * H) - I into postfix notation using an explicit stack trace table.',
            subParts: [],
            marks: 5,
            difficulty: 'Easy',
            topic: 'Stacks & Queues',
            starred: 0,
            freq: 3,
            freqLabel: 'Asked 3x',
            hint: 'Respect right-associativity of ^ and higher precedence over * and +.',
          },
          {
            num: 'Q3',
            text: 'Design an algorithm to detect and remove a cycle in a singly linked list in O(n) time and O(1) auxiliary space. Prove mathematically why Floyd’s Cycle Detection algorithm finds the cycle start node.',
            subParts: [],
            marks: 6,
            difficulty: 'Medium',
            topic: 'Linked Lists',
            starred: 1,
            freq: 4,
            freqLabel: 'Asked 4x',
            hint: 'Use fast/slow pointers: distance equation d = m*C - k shows head and meeting point are equidistant from cycle entry.',
          },
          {
            num: 'Q4',
            text: 'Insert the keys 45, 20, 60, 12, 30, 50, 75, 25, 27 sequentially into an initially empty AVL Tree. Show the balance factor at each step and specify every LL, RR, LR, or RL rotation performed.',
            subParts: [],
            marks: 8,
            difficulty: 'Medium',
            topic: 'AVL & Balanced Trees',
            starred: 1,
            freq: 5,
            freqLabel: 'Asked 5x',
            hint: 'Inserting 27 triggers an LR/RL imbalance depending on subtree placement; recompute height balance after each rotation.',
          },
          {
            num: 'Q5',
            text: 'Construct a B-Tree of order m = 4 for the keys: 10, 20, 5, 6, 12, 30, 7, 17, 3, 25. Then delete key 6 and key 12 showing node splitting and borrowing/merging.',
            subParts: [],
            marks: 7,
            difficulty: 'Hard',
            topic: 'B-Trees & Indexing',
            starred: 0,
            freq: 2,
            freqLabel: 'Asked 2x',
            hint: 'Max keys = m - 1 = 3; split median key upward on overflow.',
          },
          {
            num: 'Q6',
            text: 'Write an iterative post-order traversal algorithm for a binary tree using stacks and analyze its worst-case space complexity on a skewed tree.',
            subParts: [],
            marks: 5,
            difficulty: 'Medium',
            topic: 'Binary Trees',
            starred: 0,
            freq: 2,
            freqLabel: 'Asked 2x',
            hint: 'Track lastVisited pointer or use two stacks.',
          },
          {
            num: 'Q7',
            text: 'Explain Open Addressing collision resolution strategies (Linear Probing, Quadratic Probing, Double Hashing) with an example hash table of size 11 and h(k) = k mod 11. Discuss primary and secondary clustering.',
            subParts: [],
            marks: 6,
            difficulty: 'Medium',
            topic: 'Hashing',
            starred: 1,
            freq: 4,
            freqLabel: 'High Priority',
            hint: 'Linear probing causes primary clustering; double hashing uses h1(k) + i*h2(k) to eliminate both.',
          },
          {
            num: 'Q8',
            text: 'Apply Dijkstra’s shortest path algorithm from source vertex S on a weighted directed graph with 6 vertices (S, A, B, C, D, E). Show the priority queue state and distance relaxation table at each iteration. Why does Dijkstra fail with negative edge weights?',
            subParts: ['(a) Complete distance & predecessor table', '(b) Construct a 3-node counterexample with negative weight'],
            marks: 8,
            difficulty: 'Medium',
            topic: 'Graph Algorithms',
            starred: 1,
            freq: 5,
            freqLabel: 'Asked 5x',
            hint: 'Greedy finalization assumes path costs are monotonically non-decreasing.',
          },
          {
            num: 'Q9',
            text: 'Trace Kruskal’s Minimum Spanning Tree algorithm using Disjoint Set Union (Union by Rank and Path Compression) and prove the time complexity O(E log E).',
            subParts: [],
            marks: 6,
            difficulty: 'Medium',
            topic: 'MST & Union-Find',
            starred: 0,
            freq: 3,
            freqLabel: 'Asked 3x',
            hint: 'Sort edges O(E log E) + DSU operations O(E alpha(V)).',
          },
          {
            num: 'Q10',
            text: 'Given an array of n integers, write an O(n) algorithm using a monotonic deque to find the maximum element in every contiguous sliding window of size k.',
            subParts: [],
            marks: 5,
            difficulty: 'Hard',
            topic: 'Stacks & Queues',
            starred: 0,
            freq: 2,
            freqLabel: 'Asked 2x',
            hint: 'Maintain indices in decreasing order of values; pop out-of-window front indices.',
          },
          {
            num: 'Q11',
            text: 'Explain topological sorting using Kahn’s BFS algorithm (in-degree method) and demonstrate how it simultaneously detects cycles in a directed graph.',
            subParts: [],
            marks: 4,
            difficulty: 'Easy',
            topic: 'Graph Algorithms',
            starred: 0,
            freq: 3,
            freqLabel: 'Asked 3x',
            hint: 'If count of processed vertices < |V|, a directed cycle exists.',
          },
          {
            num: 'Q12',
            text: 'Solve the 0/1 Knapsack problem using bottom-up Dynamic Programming for weights W = [2, 3, 4, 5], values V = [3, 4, 5, 6], and capacity C = 8. Reconstruct the optimal subset of items and explain why Greedy fails for 0/1 Knapsack.',
            subParts: ['(a) Complete DP table dp[i][w]', '(b) Backtrack to list chosen items', '(c) Contrast with Fractional Knapsack'],
            marks: 10,
            difficulty: 'Hard',
            topic: 'Dynamic Programming',
            starred: 1,
            freq: 6,
            freqLabel: 'Asked 6x',
            hint: 'dp[i][w] = max(dp[i-1][w], V[i-1] + dp[i-1][w - W[i-1]]). Optimal value = 10.',
          },
        ],
      },
      {
        code: 'CS301',
        title: 'CS301 Data Structures & Algorithms — Mid-Sem 2024',
        year: 2024,
        examType: 'Mid-Sem',
        duration: 90,
        totalMarks: 30,
        questions: [
          {
            num: 'Q1',
            text: 'Evaluate the asymptotic upper bound of T(n) = 2T(n/2) + n log n using the Master Theorem or Recursion Tree method.',
            subParts: [],
            marks: 5,
            difficulty: 'Medium',
            topic: 'Asymptotic Analysis',
            starred: 1,
            freq: 4,
            freqLabel: 'Asked 4x',
            hint: 'Extended Master Theorem Case 2 gives Theta(n log^2 n).',
          },
          {
            num: 'Q2',
            text: 'Implement a Circular Queue using an array of size N with full/empty distinction and write enqueue() and dequeue() operations in C/C++.',
            subParts: [],
            marks: 5,
            difficulty: 'Easy',
            topic: 'Stacks & Queues',
            starred: 0,
            freq: 3,
            freqLabel: 'Asked 3x',
            hint: 'Check (rear + 1) % N === front for full condition.',
          },
          {
            num: 'Q3',
            text: 'Prove that the maximum number of nodes in a binary tree of height h is 2^(h+1) - 1 and construct a binary tree given Preorder [A,B,D,E,C,F] and Inorder [D,B,E,A,F,C].',
            subParts: [],
            marks: 10,
            difficulty: 'Medium',
            topic: 'Binary Trees',
            starred: 1,
            freq: 4,
            freqLabel: 'High Priority',
            hint: 'Root is first in Preorder (A); split Inorder around A for left and right subtrees.',
          },
          {
            num: 'Q4',
            text: 'Write an algorithm to build a Max-Heap in O(n) time using bottom-up heapify and prove why the build complexity is linear rather than O(n log n).',
            subParts: [],
            marks: 10,
            difficulty: 'Hard',
            topic: 'Heaps & Priority Queues',
            starred: 1,
            freq: 5,
            freqLabel: 'Asked 5x',
            hint: 'Sum_{h=0}^{log n} (n / 2^{h+1}) * O(h) converges to O(n).',
          },
        ],
      },
      {
        code: 'MA301',
        title: 'MA301 Discrete Mathematics & Graph Theory — End-Sem 2025',
        year: 2025,
        examType: 'End-Sem',
        duration: 180,
        totalMarks: 70,
        questions: [
          {
            num: 'Q1',
            text: 'Using mathematical induction, prove that n^3 + 2n is divisible by 3 for all positive integers n >= 1.',
            subParts: [],
            marks: 6,
            difficulty: 'Easy',
            topic: 'Proof Techniques',
            starred: 0,
            freq: 3,
            freqLabel: 'Asked 3x',
            hint: 'Expand (k+1)^3 + 2(k+1) = (k^3 + 2k) + 3(k^2 + k + 1).',
          },
          {
            num: 'Q2',
            text: 'Check whether the relation R = {(a, b) | a - b is divisible by 5} on Z is an Equivalence Relation. Determine all equivalence classes modulo 5.',
            subParts: [],
            marks: 8,
            difficulty: 'Easy',
            topic: 'Relations & Lattices',
            starred: 1,
            freq: 5,
            freqLabel: 'Asked 5x',
            hint: 'Verify Reflexive, Symmetric, and Transitive properties.',
          },
          {
            num: 'Q3',
            text: 'State and prove Euler’s formula for connected planar graphs (V - E + F = 2) and show that K5 and K3,3 are non-planar.',
            subParts: [],
            marks: 10,
            difficulty: 'Hard',
            topic: 'Graph Theory',
            starred: 1,
            freq: 5,
            freqLabel: 'High Priority',
            hint: 'Use E <= 3V - 6 for K5 and E <= 2V - 4 for triangle-free K3,3.',
          },
          {
            num: 'Q4',
            text: 'Solve the linear homogeneous recurrence relation a_n = 5a_{n-1} - 6a_{n-2} with initial conditions a_0 = 1, a_1 = 4.',
            subParts: [],
            marks: 8,
            difficulty: 'Medium',
            topic: 'Recurrence Relations',
            starred: 1,
            freq: 4,
            freqLabel: 'Asked 4x',
            hint: 'Characteristic equation r^2 - 5r + 6 = 0 gives roots 2 and 3; a_n = -1*2^n + 2*3^n.',
          },
        ],
      },
      {
        code: 'CS302',
        title: 'CS302 Computer Organization & Architecture — End-Sem 2024',
        year: 2024,
        examType: 'End-Sem',
        duration: 180,
        totalMarks: 70,
        questions: [
          {
            num: 'Q1',
            text: 'Explain the 5-stage RISC instruction pipeline (IF, ID, EX, MEM, WB). Identify Data Hazards, Control Hazards, and Structural Hazards with mitigation techniques (forwarding, stalling, branch prediction).',
            subParts: [],
            marks: 10,
            difficulty: 'Medium',
            topic: 'Pipelining',
            starred: 1,
            freq: 5,
            freqLabel: 'Asked 5x',
            hint: 'EX-to-EX and MEM-to-EX forwarding resolve RAW hazards except load-use (1 stall cycle).',
          },
          {
            num: 'Q2',
            text: 'A 4-way set-associative cache has 64 KB capacity with 64-byte blocks and a 32-bit physical address space. Calculate the number of bits in the Tag, Set Index, and Block Offset fields.',
            subParts: [],
            marks: 8,
            difficulty: 'Medium',
            topic: 'Cache Memory Mapping',
            starred: 1,
            freq: 6,
            freqLabel: 'Asked 6x',
            hint: 'Blocks = 1024; Sets = 1024/4 = 256 (8 index bits); Offset = 6 bits; Tag = 32 - 14 = 18 bits.',
          },
          {
            num: 'Q3',
            text: 'Demonstrate Booth’s Multiplication Algorithm for multiplying (-7) and (+3) using 5-bit two’s complement representation.',
            subParts: [],
            marks: 8,
            difficulty: 'Medium',
            topic: 'Computer Arithmetic',
            starred: 0,
            freq: 3,
            freqLabel: 'Asked 3x',
            hint: 'Track (A, Q, Q_-1) registers across 5 arithmetic right shifts.',
          },
        ],
      },
      {
        code: 'CS401',
        title: 'CS401 Operating Systems — End-Sem 2025',
        year: 2025,
        examType: 'End-Sem',
        duration: 180,
        totalMarks: 70,
        questions: [
          {
            num: 'Q1',
            text: 'Compare Round Robin (quantum = 2ms), Shortest Remaining Time First (SRTF), and Priority Scheduling for 5 processes. Compute Average Waiting Time and Turnaround Time with Gantt charts.',
            subParts: [],
            marks: 10,
            difficulty: 'Medium',
            topic: 'CPU Scheduling',
            starred: 1,
            freq: 5,
            freqLabel: 'Asked 5x',
            hint: 'TAT = Completion - Arrival; WT = TAT - Burst.',
          },
          {
            num: 'Q2',
            text: 'Explain Banker’s Algorithm for deadlock avoidance. Given Allocation, Max, and Available matrices for 5 processes and 3 resource types, determine whether the system is in a safe state and find a safe sequence.',
            subParts: [],
            marks: 10,
            difficulty: 'Medium',
            topic: 'Deadlocks',
            starred: 1,
            freq: 6,
            freqLabel: 'Asked 6x',
            hint: 'Compute Need = Max - Allocation and iteratively satisfy Need_i <= Work.',
          },
          {
            num: 'Q3',
            text: 'Write a deadlock-free solution to the Bounded-Buffer Producer-Consumer problem using semaphores (mutex, empty, full) and explain why the order of wait() operations matters.',
            subParts: [],
            marks: 8,
            difficulty: 'Hard',
            topic: 'Process Synchronization',
            starred: 1,
            freq: 4,
            freqLabel: 'High Priority',
            hint: 'Acquiring mutex before wait(empty) can deadlock if buffer is full.',
          },
          {
            num: 'Q4',
            text: 'Compare FIFO, LRU, and Optimal page replacement algorithms on the reference string 7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2 with 3 frames. Explain Belady’s Anomaly.',
            subParts: [],
            marks: 8,
            difficulty: 'Easy',
            topic: 'Virtual Memory',
            starred: 1,
            freq: 5,
            freqLabel: 'Asked 5x',
            hint: 'FIFO exhibits Belady’s Anomaly (more frames can increase page faults); LRU/Optimal are stack algorithms.',
          },
        ],
      },
      {
        code: 'CS402',
        title: 'CS402 Database Management Systems — End-Sem 2025',
        year: 2025,
        examType: 'End-Sem',
        duration: 180,
        totalMarks: 70,
        questions: [
          {
            num: 'Q1',
            text: 'Given relation R(A, B, C, D, E, F) and functional dependencies F = {AB -> C, C -> D, D -> E, E -> F, F -> A}, find all candidate keys and decompose R into BCNF while checking dependency preservation.',
            subParts: [],
            marks: 10,
            difficulty: 'Hard',
            topic: 'Normalization & BCNF',
            starred: 1,
            freq: 6,
            freqLabel: 'Asked 6x',
            hint: 'Compute attribute closures: (AB)+ covers all attributes; check LHS superkey condition for BCNF.',
          },
          {
            num: 'Q2',
            text: 'Define Conflict Serializability and View Serializability. Construct a precedence (serialization) graph for a given concurrent schedule S and verify whether S is conflict serializable.',
            subParts: [],
            marks: 8,
            difficulty: 'Medium',
            topic: 'Concurrency Control',
            starred: 1,
            freq: 5,
            freqLabel: 'Asked 5x',
            hint: 'Schedule is conflict serializable iff the precedence graph is acyclic.',
          },
          {
            num: 'Q3',
            text: 'Explain ACID properties and Write-Ahead Logging (WAL) with ARIES recovery phases (Analysis, Redo, Undo).',
            subParts: [],
            marks: 8,
            difficulty: 'Medium',
            topic: 'Transactions & Recovery',
            starred: 0,
            freq: 3,
            freqLabel: 'Asked 3x',
            hint: 'Force log records to stable storage before flushing dirty pages.',
          },
        ],
      },
      {
        code: 'CS501',
        title: 'CS501 Computer Networks — End-Sem 2025',
        year: 2025,
        examType: 'End-Sem',
        duration: 180,
        totalMarks: 70,
        questions: [
          {
            num: 'Q1',
            text: 'An organization is granted the CIDR block 192.168.16.0/20. Partition it into 4 subnets with 1000, 500, 250, and 100 hosts respectively using VLSM. List Network ID, Subnet Mask, Broadcast Address, and Usable Host Range for each.',
            subParts: [],
            marks: 10,
            difficulty: 'Medium',
            topic: 'IPv4 Subnetting & CIDR',
            starred: 1,
            freq: 6,
            freqLabel: 'Asked 6x',
            hint: 'Allocate largest host block first: /22 (1022 hosts), /23 (510 hosts), /24 (254 hosts), /25 (126 hosts).',
          },
          {
            num: 'Q2',
            text: 'Explain TCP 3-way handshake, Congestion Control (Slow Start, AIMD, Fast Retransmit, Fast Recovery), and draw the cwnd evolution graph.',
            subParts: [],
            marks: 10,
            difficulty: 'Medium',
            topic: 'TCP & Transport Layer',
            starred: 1,
            freq: 5,
            freqLabel: 'High Priority',
            hint: 'Timeout resets cwnd to 1 MSS; 3 duplicate ACKs trigger Fast Recovery (ssthresh = cwnd/2).',
          },
        ],
      },
      {
        code: 'CS101',
        title: 'CS101 Programming in C — End-Sem 2024',
        year: 2024,
        examType: 'End-Sem',
        duration: 180,
        totalMarks: 70,
        questions: [
          {
            num: 'Q1',
            text: 'Explain pointer arithmetic, call-by-value vs call-by-reference, and write a C function using pointers to reverse an array in-place without extra memory.',
            subParts: [],
            marks: 8,
            difficulty: 'Easy',
            topic: 'Pointers & Memory',
            starred: 1,
            freq: 5,
            freqLabel: 'Asked 5x',
            hint: 'Use two pointers *left and *right swapping until left >= right.',
          },
          {
            num: 'Q2',
            text: 'Differentiate between malloc(), calloc(), realloc(), and free(). Write a C program to dynamically allocate a 2D matrix of size R x C and compute its transpose.',
            subParts: [],
            marks: 8,
            difficulty: 'Medium',
            topic: 'Dynamic Memory Allocation',
            starred: 1,
            freq: 4,
            freqLabel: 'Asked 4x',
            hint: 'calloc zero-initializes memory; always free inner row pointers before outer array.',
          },
        ],
      },
      {
        code: 'MA201',
        title: 'MA201 Engineering Mathematics II — End-Sem 2024',
        year: 2024,
        examType: 'End-Sem',
        duration: 180,
        totalMarks: 70,
        questions: [
          {
            num: 'Q1',
            text: 'Find the Laplace Transform of f(t) = e^(-2t) * sin(3t) + t^2 * cos(t) and solve y\'\' + 4y\' + 4y = e^(-2t) with y(0) = 0, y\'(0) = 1.',
            subParts: [],
            marks: 10,
            difficulty: 'Medium',
            topic: 'Laplace Transforms',
            starred: 1,
            freq: 5,
            freqLabel: 'Asked 5x',
            hint: 'Use First Shifting Theorem L{e^(at)f(t)} = F(s-a).',
          },
        ],
      },
      {
        code: 'CS602',
        title: 'CS602 Machine Learning — End-Sem 2025',
        year: 2025,
        examType: 'End-Sem',
        duration: 180,
        totalMarks: 70,
        questions: [
          {
            num: 'Q1',
            text: 'Derive the weight update rule for Binary Logistic Regression using Maximum Likelihood Estimation (Binary Cross-Entropy loss) and Gradient Descent.',
            subParts: [],
            marks: 10,
            difficulty: 'Medium',
            topic: 'Supervised Learning',
            starred: 1,
            freq: 4,
            freqLabel: 'Asked 4x',
            hint: 'Sigmoid derivative sigma(z)*(1-sigma(z)) cancels neatly with log-loss denominator.',
          },
          {
            num: 'Q2',
            text: 'Explain the Bias-Variance tradeoff, L1 (Lasso) vs L2 (Ridge) regularization, and why L1 induces sparsity in feature weights.',
            subParts: [],
            marks: 8,
            difficulty: 'Medium',
            topic: 'Regularization & Evaluation',
            starred: 1,
            freq: 5,
            freqLabel: 'High Priority',
            hint: 'L1 diamond constraint corners intersect contour ellipses along axes.',
          },
        ],
      },
      {
        code: 'CS701',
        title: 'CS701 Distributed Systems — End-Sem 2025',
        year: 2025,
        examType: 'End-Sem',
        duration: 180,
        totalMarks: 70,
        questions: [
          {
            num: 'Q1',
            text: 'State the CAP Theorem and PACELC Theorem. Compare Raft and Paxos consensus protocols with respect to leader election and log replication.',
            subParts: [],
            marks: 10,
            difficulty: 'Hard',
            topic: 'Consensus & Replication',
            starred: 1,
            freq: 4,
            freqLabel: 'Asked 4x',
            hint: 'During network partition P, choose Consistency (CP) or Availability (AP).',
          },
        ],
      },
      {
        code: 'CS801',
        title: 'CS801 Deep Learning — End-Sem 2025',
        year: 2025,
        examType: 'End-Sem',
        duration: 180,
        totalMarks: 70,
        questions: [
          {
            num: 'Q1',
            text: 'Derive Scaled Dot-Product Attention in Transformers: Attention(Q, K, V) = softmax(QK^T / sqrt(d_k))V. Explain why scaling by sqrt(d_k) prevents vanishing gradients in softmax.',
            subParts: [],
            marks: 10,
            difficulty: 'Hard',
            topic: 'Transformers & Attention',
            starred: 1,
            freq: 5,
            freqLabel: 'High Priority',
            hint: 'Dot product variance scales as d_k; dividing by sqrt(d_k) keeps unit variance.',
          },
        ],
      },
    ];

    let sampleQuestionForBookmark = null;
    for (const p of papersWithQuestions) {
      const sub = subjectMap.get(p.code);
      if (!sub) continue;
      const paperRes = await tx.run(
        `INSERT INTO papers (semester_id, subject_id, title, year, exam_type, duration_minutes, total_marks, status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'published', ?)`,
        [sub.sem, sub.id, p.title, p.year, p.examType, p.duration, p.totalMarks, adminId]
      );
      const paperId = Number(paperRes.lastInsertRowid);

      for (const q of p.questions) {
        const qRes = await tx.run(
          `INSERT INTO questions (paper_id, semester_id, subject_id, question_number, question_text, sub_parts_json, marks, difficulty, topic_tag, is_starred, frequency_count, frequency_label, answer_hint)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            paperId,
            sub.sem,
            sub.id,
            q.num,
            q.text,
            JSON.stringify(q.subParts || []),
            q.marks,
            q.difficulty,
            q.topic,
            q.starred,
            q.freq,
            q.freqLabel,
            q.hint,
          ]
        );
        if (!sampleQuestionForBookmark && q.num === 'Q12') {
          sampleQuestionForBookmark = Number(qRes.lastInsertRowid);
        }
      }
    }

    // 5. Seed Study Materials & Last-Minute Revision (LMR) Sheets
    const materialsData = [
      {
        code: 'CS301',
        title: 'DSA Rapid Formula & Time-Complexity Cheat Sheet (LMR)',
        category: 'LMR',
        isLmr: 1,
        description: 'All Big-O bounds, Recurrence Master Theorem cases, AVL rotation rules, and Graph traversal complexities on 1 page.',
        tags: 'Sorting,Trees,Graphs,DP,Cheat Sheet',
        content: `### Master Theorem Quick Reference\n- **T(n) = aT(n/b) + f(n)** where c = log_b(a)\n- Case 1: f(n) = O(n^(c-ε)) -> **Θ(n^c)**\n- Case 2: f(n) = Θ(n^c log^k n) -> **Θ(n^c log^(k+1) n)**\n- Case 3: f(n) = Ω(n^(c+ε)) -> **Θ(f(n))**\n\n### Critical Sorting & Tree Complexities\n| Algorithm | Best | Average | Worst | Space |\n|---|---|---|---|---|\n| Quick Sort | O(n log n) | O(n log n) | O(n²) | O(log n) |\n| Merge Sort | O(n log n) | O(n log n) | O(n log n) | O(n) |\n| Heap Sort | O(n log n) | O(n log n) | O(n log n) | O(1) |\n| AVL Insert/Delete | O(log n) | O(log n) | O(log n) | O(1) |\n\n### 5 Must-Revise LMR Questions\n1. **Floyd Cycle Proof** — why meeting point + head advance meets at cycle entry.\n2. **AVL Rotations** — LL (Right Rotate), RR (Left Rotate), LR (Left then Right), RL (Right then Left).\n3. **Dijkstra vs Bellman-Ford** — O((V+E)log V) non-negative vs O(VE) negative edges.\n4. **0/1 Knapsack DP** — \`dp[w] = max(dp[w], val + dp[w - wt])\` iterating backwards.\n5. **Build-Heap O(n)** — bottom-up \`heapify\` from \`n/2 - 1\` down to \`0\`.`,
      },
      {
        code: 'CS301',
        title: 'Topper Handwritten Notes: Trees, Heaps & Dynamic Programming',
        category: 'Topper Notes',
        isLmr: 0,
        description: 'Annotated diagrams for AVL rotations, B-Tree splits, Dijkstra relaxation tables, and DP state transitions.',
        tags: 'Topper Notes,AVL,DP,Graphs',
        content: `### Unit 3 & Unit 5 Condensed Topper Notes\n- **AVL Balance Factor**: \`BF(node) = height(left) - height(right) ∈ {-1, 0, +1}\`.\n- **B-Tree of Order m**: Every internal node has at most \`m\` children and \`m - 1\` keys; root has at least 2 children.\n- **DP Memoization vs Tabulation**: Use tabulation when stack depth may overflow or when all subproblems are needed.`,
      },
      {
        code: 'CS301',
        title: 'CS301 Lab Manual: Complete C++ / Python Implementations',
        category: 'Lab Manual',
        isLmr: 0,
        description: '12 lab programs covering Linked Lists, Expression Conversion, BST/AVL, Dijkstra, and 0/1 Knapsack.',
        tags: 'Lab,Code,Algorithms',
        content: `### Lab Experiment Index\n1. Infix to Postfix & Postfix Evaluation\n2. Circular Linked List & Doubly Linked List\n3. BST Traversals (Recursive & Iterative)\n4. AVL Tree Rotations\n5. Dijkstra & Kruskal MST\n6. 0/1 Knapsack & LCS using Tabulation`,
      },
      {
        code: 'MA301',
        title: 'Discrete Math Last-Minute Identities & Theorem Sheet (LMR)',
        category: 'Formula Sheet',
        isLmr: 1,
        description: 'Boolean algebra laws, Pigeonhole Principle, Euler Planar formula, and Generating Functions summary.',
        tags: 'Formulas,Planar Graphs,Recurrences',
        content: `### Exam Hall Formula Sheet\n- **Handshaking Lemma**: \`Sum of degrees = 2|E|\`\n- **Euler Planar Formula**: \`V - E + F = 2\` (for connected planar graph)\n- **Planarity Necessary Conditions**: \`E <= 3V - 6\` (simple planar), \`E <= 2V - 4\` (bipartite/triangle-free)\n- **Number of Functions** from A (m) to B (n): \`n^m\`; Bijections when \`m = n\`: \`n!\``,
      },
      {
        code: 'CS302',
        title: 'COA Cache Mapping & Pipeline Hazards Quick Guide (LMR)',
        category: 'LMR',
        isLmr: 1,
        description: 'Bit-splitting formulas for Direct, Set-Associative, and Fully Associative caches plus CPI speedup equations.',
        tags: 'Cache,Pipelining,CPI',
        content: `### Cache Address Bit Partition\n- **Block Offset** = \`log2(Block Size in Bytes)\`\n- **Set Index** = \`log2(Number of Sets)\` where \`Sets = Cache Size / (Block Size * Associativity)\`\n- **Tag Bits** = \`Physical Address Bits - Set Index Bits - Block Offset Bits\`\n- **Pipeline Speedup** = \`k / (1 + Stall Cycles per Instruction)\``,
      },
      {
        code: 'CS401',
        title: 'OS Scheduling, Deadlocks & Page Replacement LMR Pack',
        category: 'LMR',
        isLmr: 1,
        description: 'Solved numerical templates for Gantt charts, Banker’s Safe Sequence, and Page Fault counting.',
        tags: 'OS,Bankers,Scheduling,Paging',
        content: `### OS Rapid Revision Checklist\n- **Wait/Turnaround Formulas**: \`TAT = CT - AT\`, \`WT = TAT - BT\`\n- **Banker’s Safety Check**: Need = Max - Allocation; iterate until all Finish[i] == true.\n- **Effective Access Time (EAT)**: \`(1 - p) * ma + p * page_fault_service_time\``,
      },
      {
        code: 'CS402',
        title: 'DBMS Normalization (1NF to BCNF) & SQL Solved Bank',
        category: 'Question Bank',
        isLmr: 0,
        description: '25 solved canonical cover, candidate key, BCNF decomposition, and conflict-serializability problems.',
        tags: 'DBMS,BCNF,SQL,Serializability',
        content: `### Finding Candidate Keys Fast\n1. Identify attributes never appearing on RHS -> **Must be in every candidate key**.\n2. Compute closure \`X+\`. If \`X+\` contains all attributes, \`X\` is a candidate key.\n3. Check **BCNF**: For every non-trivial FD \`X -> Y\`, \`X\` must be a superkey.`,
      },
      {
        code: 'CS501',
        title: 'CN Subnetting & TCP Congestion Control Cheat Sheet (LMR)',
        category: 'LMR',
        isLmr: 1,
        description: 'CIDR powers-of-2 table, VLSM step-by-step allocation, and TCP cwnd state transitions.',
        tags: 'CIDR,VLSM,TCP',
        content: `### CIDR Prefix Cheat Table\n- \`/24\` = 256 IPs (254 usable) | Mask \`.0\`\n- \`/25\` = 128 IPs (126 usable) | Mask \`.128\`\n- \`/26\` = 64 IPs (62 usable) | Mask \`.192\`\n- \`/27\` = 32 IPs (30 usable) | Mask \`.224\``,
      },
      {
        code: 'CS101',
        title: 'C Programming Pointers & Structures Lecture Slides',
        category: 'Lecture Slides',
        isLmr: 0,
        description: 'Complete slide deck on pointers, dynamic memory allocation, file handling, and recursion.',
        tags: 'C,Pointers,Slides',
        content: `### Key C Exam Traps\n- Dangling vs Wild vs NULL pointers.\n- \`sizeof(array)\` vs \`sizeof(pointer)\` inside function parameters.\n- Always pair \`malloc/calloc\` with \`free\`.`,
      },
      {
        code: 'CS602',
        title: 'Machine Learning Loss Functions & Regularization LMR',
        category: 'Formula Sheet',
        isLmr: 1,
        description: 'Gradient descent updates, SVM margin optimization, Decision Tree Entropy/Gini, and ROC-AUC metrics.',
        tags: 'ML,Formulas,Loss',
        content: `### Core ML Formulas\n- **Entropy**: \`H(S) = -Sum p_i log2(p_i)\`\n- **Gini Impurity**: \`1 - Sum p_i^2\`\n- **Ridge Loss**: \`MSE + lambda * ||w||_2^2\`\n- **Lasso Loss**: \`MSE + lambda * ||w||_1\``,
      },
    ];

    const matIds = [];
    for (const m of materialsData) {
      const sub = subjectMap.get(m.code);
      if (!sub) continue;
      const res = await tx.run(
        `INSERT INTO materials (semester_id, subject_id, title, category, description, content_markdown, file_url, is_lmr, tags)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [sub.sem, sub.id, m.title, m.category, m.description, m.content, null, m.isLmr, m.tags]
      );
      matIds.push({ id: Number(res.lastInsertRowid), code: m.code });
    }

    // 6. Seed Official Syllabus Units (Sem 1-8, especially detailed in Sem 3, 4, 5)
    const syllabusData = [
      // Sem 3: CS301
      {
        code: 'CS301',
        unit: 1,
        title: 'Asymptotic Analysis, Arrays & Linked Lists',
        weightage: 20,
        topics: [
          { id: 'cs301-u1-t1', title: 'Big-O, Omega, Theta & Master Theorem', hours: 4 },
          { id: 'cs301-u1-t2', title: 'Singly, Doubly & Circular Linked Lists', hours: 4 },
          { id: 'cs301-u1-t3', title: 'Floyd Cycle Detection & Sparse Matrices', hours: 3 },
        ],
      },
      {
        code: 'CS301',
        unit: 2,
        title: 'Stacks, Queues & Recursion Applications',
        weightage: 15,
        topics: [
          { id: 'cs301-u2-t1', title: 'Infix to Postfix & Expression Evaluation', hours: 3 },
          { id: 'cs301-u2-t2', title: 'Circular Queue, Deque & Priority Queue', hours: 3 },
        ],
      },
      {
        code: 'CS301',
        unit: 3,
        title: 'Trees, AVL, Heaps & B-Trees',
        weightage: 25,
        topics: [
          { id: 'cs301-u3-t1', title: 'Binary Tree Traversals & BST Operations', hours: 4 },
          { id: 'cs301-u3-t2', title: 'AVL Tree Rotations (LL, RR, LR, RL)', hours: 4 },
          { id: 'cs301-u3-t3', title: 'Binary Heaps, Heapify & B-Tree Indexing', hours: 4 },
        ],
      },
      {
        code: 'CS301',
        unit: 4,
        title: 'Hashing & Graph Algorithms',
        weightage: 20,
        topics: [
          { id: 'cs301-u4-t1', title: 'Open Addressing & Separate Chaining', hours: 3 },
          { id: 'cs301-u4-t2', title: 'BFS, DFS, Topological Sort & DSU', hours: 4 },
          { id: 'cs301-u4-t3', title: 'Dijkstra Shortest Path & Kruskal/Prim MST', hours: 4 },
        ],
      },
      {
        code: 'CS301',
        unit: 5,
        title: 'Sorting & Dynamic Programming Foundations',
        weightage: 20,
        topics: [
          { id: 'cs301-u5-t1', title: 'Quick Sort, Merge Sort & Radix Sort', hours: 3 },
          { id: 'cs301-u5-t2', title: '0/1 Knapsack, LCS & Memoization vs Tabulation', hours: 5 },
        ],
      },
      // Sem 3: MA301
      {
        code: 'MA301',
        unit: 1,
        title: 'Propositional Logic & Proof Techniques',
        weightage: 25,
        topics: [
          { id: 'ma301-u1-t1', title: 'Truth Tables, Quantifiers & Rules of Inference', hours: 4 },
          { id: 'ma301-u1-t2', title: 'Mathematical Induction & Pigeonhole Principle', hours: 4 },
        ],
      },
      {
        code: 'MA301',
        unit: 2,
        title: 'Sets, Relations, Posets & Lattices',
        weightage: 25,
        topics: [
          { id: 'ma301-u2-t1', title: 'Equivalence Relations & Partitions', hours: 4 },
          { id: 'ma301-u2-t2', title: 'Hasse Diagrams & Boolean Lattices', hours: 4 },
        ],
      },
      {
        code: 'MA301',
        unit: 3,
        title: 'Recurrence Relations & Graph Planarity',
        weightage: 50,
        topics: [
          { id: 'ma301-u3-t1', title: 'Homogeneous & Non-Homogeneous Recurrences', hours: 5 },
          { id: 'ma301-u3-t2', title: 'Euler & Hamiltonian Graphs, Planar Graphs', hours: 5 },
        ],
      },
      // Sem 3: CS302
      {
        code: 'CS302',
        unit: 1,
        title: 'Instruction Sets, Pipelining & Cache Memory',
        weightage: 100,
        topics: [
          { id: 'cs302-u1-t1', title: '5-Stage RISC Pipeline & Hazard Forwarding', hours: 5 },
          { id: 'cs302-u1-t2', title: 'Direct & Set-Associative Cache Mapping', hours: 5 },
          { id: 'cs302-u1-t3', title: 'Booth Multiplication & IEEE-754 Floating Point', hours: 4 },
        ],
      },
      // Sem 4: CS401 & CS402
      {
        code: 'CS401',
        unit: 1,
        title: 'Processes, CPU Scheduling & Deadlocks',
        weightage: 50,
        topics: [
          { id: 'cs401-u1-t1', title: 'FCFS, SJF, SRTF & Round Robin Scheduling', hours: 5 },
          { id: 'cs401-u1-t2', title: 'Semaphores, Monitors & Banker’s Algorithm', hours: 6 },
        ],
      },
      {
        code: 'CS401',
        unit: 2,
        title: 'Memory Management & Virtual Memory',
        weightage: 50,
        topics: [
          { id: 'cs401-u2-t1', title: 'Paging, TLB & Multi-level Page Tables', hours: 5 },
          { id: 'cs401-u2-t2', title: 'FIFO, LRU, Optimal Replacement & Thrashing', hours: 5 },
        ],
      },
      {
        code: 'CS402',
        unit: 1,
        title: 'ER Modeling, Relational Algebra & Normalization',
        weightage: 55,
        topics: [
          { id: 'cs402-u1-t1', title: 'ER to Relational Schema & SQL Joins', hours: 5 },
          { id: 'cs402-u1-t2', title: 'Functional Dependencies, 3NF & BCNF', hours: 6 },
        ],
      },
      {
        code: 'CS402',
        unit: 2,
        title: 'Transactions, Concurrency & Indexing',
        weightage: 45,
        topics: [
          { id: 'cs402-u2-t1', title: 'ACID, Conflict Serializability & 2PL', hours: 5 },
          { id: 'cs402-u2-t2', title: 'B+ Trees & ARIES Crash Recovery', hours: 4 },
        ],
      },
      // Sem 5: CS501
      {
        code: 'CS501',
        unit: 1,
        title: 'Network Layer, CIDR Subnetting & Routing',
        weightage: 50,
        topics: [
          { id: 'cs501-u1-t1', title: 'IPv4 Addressing, CIDR & VLSM Subnetting', hours: 5 },
          { id: 'cs501-u1-t2', title: 'OSPF, BGP & Distance Vector Routing', hours: 5 },
        ],
      },
      {
        code: 'CS501',
        unit: 2,
        title: 'Transport Layer (TCP/UDP) & Application Protocols',
        weightage: 50,
        topics: [
          { id: 'cs501-u2-t1', title: 'TCP Flow Control & Congestion Control (AIMD)', hours: 5 },
          { id: 'cs501-u2-t2', title: 'HTTP/2, DNS & TLS Handshake', hours: 4 },
        ],
      },
      // Sem 1, 2, 6, 7, 8 quick syllabus units so every semester feels complete
      {
        code: 'CS101',
        unit: 1,
        title: 'C Fundamentals, Control Flow & Pointers',
        weightage: 100,
        topics: [
          { id: 'cs101-u1-t1', title: 'Loops, Functions & Recursion in C', hours: 6 },
          { id: 'cs101-u1-t2', title: 'Pointers, Arrays & Dynamic Memory (malloc/free)', hours: 6 },
        ],
      },
      {
        code: 'MA201',
        unit: 1,
        title: 'ODEs, Laplace Transforms & Fourier Series',
        weightage: 100,
        topics: [
          { id: 'ma201-u1-t1', title: 'Higher-Order Linear ODEs', hours: 6 },
          { id: 'ma201-u1-t2', title: 'Laplace & Inverse Laplace Transforms', hours: 6 },
        ],
      },
      {
        code: 'CS602',
        unit: 1,
        title: 'Supervised Learning, Regularization & Ensembles',
        weightage: 100,
        topics: [
          { id: 'cs602-u1-t1', title: 'Linear/Logistic Regression & Gradient Descent', hours: 6 },
          { id: 'cs602-u1-t2', title: 'SVM, Decision Trees & Random Forests', hours: 6 },
        ],
      },
      {
        code: 'CS701',
        unit: 1,
        title: 'Logical Clocks, Consensus & Fault Tolerance',
        weightage: 100,
        topics: [
          { id: 'cs701-u1-t1', title: 'Lamport & Vector Clocks', hours: 5 },
          { id: 'cs701-u1-t2', title: 'CAP Theorem, Paxos & Raft Consensus', hours: 6 },
        ],
      },
      {
        code: 'CS801',
        unit: 1,
        title: 'CNNs, Sequence Models & Transformers',
        weightage: 100,
        topics: [
          { id: 'cs801-u1-t1', title: 'Backpropagation, BatchNorm & ResNets', hours: 5 },
          { id: 'cs801-u1-t2', title: 'Self-Attention & Transformer Architecture', hours: 6 },
        ],
      },
    ];

    const sem3UnitTopics = [];
    for (const u of syllabusData) {
      const sub = subjectMap.get(u.code);
      if (!sub) continue;
      const res = await tx.run(
        `INSERT INTO syllabus_units (semester_id, subject_id, unit_number, unit_title, weightage_percent, topics_json)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [sub.sem, sub.id, u.unit, u.title, u.weightage, JSON.stringify(u.topics)]
      );
      const unitId = Number(res.lastInsertRowid);
      if (sub.sem === 3) {
        for (const t of u.topics) {
          sem3UnitTopics.push({ unitId, topicId: t.id });
        }
      }
    }

    if (studentId) {
      for (const item of sem3UnitTopics.slice(0, 14)) {
        await tx.run(
          'INSERT INTO syllabus_progress (user_id, unit_id, topic_id, completed) VALUES (?, ?, ?, 1)',
          [studentId, item.unitId, item.topicId]
        );
      }

      if (sampleQuestionForBookmark) {
        await tx.run(
          'INSERT INTO bookmarks (user_id, question_id, deck_type, note) VALUES (?, ?, ?, ?)',
          [studentId, sampleQuestionForBookmark, 'revision_deck', 'Revise DP state transition & reconstruction before exam']
        );
      }
      if (matIds.length >= 2) {
        await tx.run('INSERT INTO bookmarks (user_id, material_id, deck_type) VALUES (?, ?, ?)', [
          studentId,
          matIds[0].id,
          'material_done',
        ]);
        await tx.run('INSERT INTO bookmarks (user_id, material_id, deck_type) VALUES (?, ?, ?)', [
          studentId,
          matIds[3].id,
          'material_done',
        ]);
      }
    }
  });
  console.log('Seed complete.');
}

/**
 * Idempotently seeds sample community student uploads (approved & pending) so the
 * top-rated list and admin approval queue work immediately even on existing DBs.
 */
export async function seedStudentUploadsIfEmpty() {
  const db = getDb();
  const existing = await db.get('SELECT COUNT(*) AS count FROM student_uploads');
  if (existing && Number(existing.count) > 0) return;

  const cs301 = (await db.get('SELECT id FROM subjects WHERE code = ?', ['CS301']))?.id || null;
  const ma301 = (await db.get('SELECT id FROM subjects WHERE code = ?', ['MA301']))?.id || null;
  const cs801 = (await db.get('SELECT id FROM subjects WHERE code = ?', ['CS801']))?.id || null;
  const cs401 = (await db.get('SELECT id FROM subjects WHERE code = ?', ['CS401']))?.id || null;

  const samples = [
    ['Riya Verma', 'N23CS0412', 3, cs301, 'DSA Handwritten AVL & Graph Notes (Complete Unit 3-4)', 'Step-by-step solved AVL rotations and Dijkstra trace tables from class.', 'pdf', '/uploads/sample-dsa-notes.txt', 'DSA_Unit3_4_TopperNotes.pdf', 'approved', 4.9, 24],
    ['Karan Mehta', 'N23CS0189', 3, cs301, 'Mid-Sem 2024 Solved Paper Scan (Photo)', 'Clear photo scan of solved Mid-Sem question paper with marking scheme.', 'photo', '/uploads/sample-midsem-photo.svg', 'MidSem_2024_Solved.png', 'approved', 4.5, 14],
    ['Ananya Reddy', 'N23CS0771', 3, ma301, 'Discrete Math Planar Graphs & Recurrence Sheet', 'Condensed 2-page formula sheet used before End-Sem.', 'other', '/uploads/sample-discrete-sheet.txt', 'Discrete_Math_Formulas.docx', 'approved', 4.2, 9],
    ['Devansh Patel', 'N22CS0315', 8, cs801, 'Transformer Attention & Backprop Solved Derivations', 'Full mathematical derivation of Scaled Dot-Product Attention.', 'pdf', '/uploads/sample-dl-notes.txt', 'CS801_Attention_Derivations.pdf', 'approved', 4.8, 19],
    ['Sneha Iyer', 'N22CS0504', 8, cs801, 'Deep Learning End-Sem 2024 Question Paper Photo', 'Scanned paper photo uploaded for batchmates.', 'photo', '/uploads/sample-dl-photo.svg', 'DL_2024_Paper.jpg', 'approved', 4.4, 11],
    ['Rohit Nair', 'N23CS0890', 4, cs401, 'OS Banker Algorithm Numericals Collection', 'Pending admin review: 10 solved Banker safety sequence examples.', 'pdf', '/uploads/sample-os-bankers.txt', 'OS_Bankers_Practice.pdf', 'pending', 0, 0],
  ];

  for (const row of samples) {
    await db.run(
      `INSERT INTO student_uploads
        (student_name, niat_id, niat_id_masked, semester_id, subject_id, title, description, file_type, file_url, original_filename, status, avg_rating, rating_count)
       VALUES (?, ?, 'N**********', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      row
    );
  }
}

/**
 * Ensures an administrator configured via ADMIN_EMAIL & ADMIN_PASSWORD env vars
 * exists and is approved, even when the database was already seeded earlier.
 */
export async function ensureConfiguredAdmin() {
  if (!config.adminEmail || !config.adminPassword) return;
  const db = getDb();
  const normalizedEmail = config.adminEmail.toLowerCase();
  const hash = bcrypt.hashSync(config.adminPassword, 10);
  const targetDate = new Date(Date.now() + 18 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const existing = await db.get('SELECT id FROM users WHERE email = ?', [normalizedEmail]);
  if (existing) {
    await db.run(
      "UPDATE users SET password_hash = ?, role = 'admin', admin_status = 'approved' WHERE id = ?",
      [hash, existing.id]
    );
  } else {
    await db.run(
      `INSERT INTO users (name, email, password_hash, role, admin_status, selected_semester, exam_target_date)
       VALUES (?, ?, ?, 'admin', 'approved', 3, ?)`,
      ['Exam Cell Admin', normalizedEmail, hash, targetDate]
    );
  }
}
