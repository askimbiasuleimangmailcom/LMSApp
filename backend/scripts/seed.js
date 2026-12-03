require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const User = require('../models/User');
const Course = require('../models/Course');

const instructors = [
  { name: 'Dr. Maya Chen', email: 'maya.chen@lms.example', password: 'Instructor123!', role: 'instructor', profile: { firstName: 'Maya', lastName: 'Chen', phoneNumber: '+99999999999', designation: 'Instructor' } },
  { name: 'Marcus Johnson', email: 'marcus.johnson@lms.example', password: 'Instructor123!', role: 'instructor', profile: { firstName: 'Marcus', lastName: 'Johnson', phoneNumber: '+99999999999', designation: 'Instructor' } },
  { name: 'Sophia Ramirez', email: 'sophia.ramirez@lms.example', password: 'Instructor123!', role: 'instructor', profile: { firstName: 'Sophia', lastName: 'Ramirez', phoneNumber: '+99999999999', designation: 'Instructor' } },
  { name: 'Daniel Okafor', email: 'daniel.okafor@lms.example', password: 'Instructor123!', role: 'instructor', profile: { firstName: 'Daniel', lastName: 'Okafor', phoneNumber: '+99999999999', designation: 'Instructor' } },
];

const courses = [
  {
    instructorEmail: 'maya.chen@lms.example',
    title: 'The Complete UX Design Process',
    chapterTitles: ['Discover and Frame', 'Understand and Structure', 'Design and Prototype', 'Validate and Communicate'],
    description: 'Master the complete user experience design workflow—from research and strategy through prototyping, usability testing, and a polished handoff. This project-based course teaches you how to frame the right problem, uncover user needs, make evidence-led decisions, and communicate designs clearly. You will finish with a reusable design case study and an end-to-end portfolio project.',
    thumbnail: 'https://images.unsplash.com/photo-1559028012-481c04fa702d?auto=format&fit=crop&w=1200&q=85',
    lessons: [
      ['Welcome to the UX Design Process', 'https://www.youtube.com/watch?v=UQT-H11iZgI', 'In this opening lesson, map the full UX lifecycle and understand how discovery, definition, design, validation, and delivery work together. We also introduce the course project: redesigning an appointment workflow for a small healthcare provider. The goal is not to jump straight into visual polish, but to use the process to make informed decisions.', 16],
      ['Understanding Users and Context', '', 'Learn to define a meaningful research question and choose the right method for it. This lesson compares interviews, contextual inquiry, surveys, analytics, and usability testing. You will create a recruiting brief, prepare an interview guide, and identify the participant criteria that will keep findings representative and useful.', 22],
      ['Synthesis and Insight Generation', '', 'Turn raw observations into actionable insight. Practice affinity mapping, tagging evidence, identifying patterns, separating observations from interpretations, and writing problem statements grounded in user behavior. You will create personas only when they support a decision and avoid turning stereotypes into false specifications.', 25],
      ['Information Architecture and User Flows', '', 'Structure content and define the path people follow to complete a task. Learn to create navigation models, page hierarchies, task flows, and edge-case states. The exercise is to redesign the appointment booking journey, reducing friction while preserving important constraints such as availability and accessibility.', 28],
      ['Wireframing for Clarity', '', 'Move quickly from concepts to low-fidelity wireframes. Focus on hierarchy, layout, interaction, and requirements rather than decoration. Learn common annotation techniques and present multiple directions with explicit tradeoffs. You will use a critique framework to improve the concept before visual design begins.', 24],
      ['Building a High-Fidelity Prototype', '', 'Apply visual design foundations—typography, spacing, color, components, and states—to transform wireframes into a realistic prototype. Create a consistent component library, check contrast, and define keyboard and screen-reader behavior. The lesson also covers mobile, desktop, and error-state considerations.', 30],
      ['Planning and Running Usability Tests', '', 'Prepare a test script, define success metrics, recruit representative participants, and run a moderated or unmoderated study. Learn to reduce confirmation bias, observe without leading, capture qualitative and quantitative evidence, and distinguish a usability issue from a preference. You will document severity and frequency.', 32],
      ['From Findings to Portfolio Case Study', '', 'Close the loop with prioritized findings and a clear iteration plan. This final lesson shows how to present the business context, research evidence, design decisions, outcomes, and constraints in a persuasive case study. You will also prepare for stakeholder and recruiter questions about your process.', 21],
    ],
  },
  {
    instructorEmail: 'marcus.johnson@lms.example',
    title: 'Modern JavaScript: From Fundamentals to APIs',
    chapterTitles: ['JavaScript Foundations', 'Working with the Web', 'Asynchronous Applications', 'Architecture and Quality'],
    description: 'Become a confident JavaScript developer by learning how the language works in real browser and Node.js applications. This course covers variables and types, functions, collections, asynchronous programming, DOM fundamentals, API design, modules, debugging, testing, and modern best practices. Every concept is reinforced with practical mini-projects and production-minded examples.',
    thumbnail: 'https://images.unsplash.com/photo-1515879218367-8466d910aaa4?auto=format&fit=crop&w=1200&q=85',
    lessons: [
      ['JavaScript Mental Models', '', 'Build a strong foundation by reviewing the execution environment, values, expressions, statements, scope, the call stack, and the event loop. Learn to read code predictably and distinguish declarations, references, and evaluation. We establish the debugging workflow used throughout the course.', 18],
      ['Types, Functions, and Control Flow', '', 'Use primitives and objects effectively, understand coercion and strict equality, and write clear functions with parameters, default values, rest parameters, and closures. Learn to choose readable control flow and represent invalid states explicitly instead of relying on hidden conventions.', 27],
      ['Arrays, Objects, and Data Transformation', '', 'Work with collections using map, filter, reduce, find, destructuring, spread syntax, and immutability patterns. This lesson includes a data-cleaning exercise that teaches you to validate unknown input and transform messy records into reliable application objects.', 31],
      ['The DOM and Browser Events', '', 'Select elements, render dynamic content safely, manage events, and organize state in a browser application. Learn event propagation, delegation, forms, accessibility, and when to use declarative versus imperative updates. The practical project is an interactive task dashboard.', 34],
      ['Asynchronous JavaScript', '', 'Understand promises, async and await, concurrent operations, cancellation, and error handling. Explore microtasks and task scheduling so that asynchronous behavior becomes predictable. Build a request workflow that handles loading, success, empty, timeout, and failure states.', 36],
      ['Working with REST APIs', '', 'Connect JavaScript applications to JSON APIs safely and effectively. Learn HTTP methods, headers, status codes, query parameters, authentication, retries, AbortController, pagination, and rate limiting. The lesson includes robust parsing and a typed response-to-view data flow.', 29],
      ['Modules and Application Architecture', '', 'Organize code with ES modules, separate responsibilities, and reduce coupling. Learn about pure functions, dependency injection, configuration boundaries, and simple state management. Refactor the task dashboard into maintainable modules without overengineering.', 26],
      ['Debugging and Automated Testing', '', 'Adopt a systematic debugging process using breakpoints, stack traces, logging, and regression analysis. Learn unit and integration testing patterns, fixtures, mocks, and testable date or network boundaries. Finish with a test suite that verifies the core application behavior.', 33],
    ],
  },
  {
    instructorEmail: 'sophia.ramirez@lms.example',
    title: 'Digital Marketing Strategy and Growth',
    chapterTitles: ['Strategy and Audience', 'Build and Reach', 'Convert and Retain', 'Measure and Grow'],
    description: 'Build a measurable digital marketing strategy that connects customer needs, brand positioning, content, paid acquisition, analytics, and experimentation. Learn to define an ideal customer, audit channels, plan campaigns, create useful content, interpret conversion data, and allocate budget to opportunities with the strongest evidence.',
    thumbnail: 'https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1200&q=85',
    lessons: [
      ['Strategy Before Channels', '', 'Start from the business model, customer problem, and desired outcome rather than a channel checklist. Define an actionable audience, value proposition, positioning statement, and marketing objective. Learn to express strategy as a set of choices and exclusions.', 20],
      ['Audience Research and Customer Journeys', '', 'Combine interviews, search demand, competitor evidence, and analytics to understand customer motivations and barriers. Map awareness, consideration, conversion, onboarding, and retention moments. Identify questions people need answered before they make a decision.', 28],
      ['Content Strategy and Editorial Planning', '', 'Create a content system that matches intent and moves the customer through the journey. Learn topic clusters, editorial briefs, content differentiation, reuse, and quality standards. Plan a 30-day campaign around one core insight and distribute it across owned channels.', 30],
      ['Search Engine Optimization', '', 'Build search visibility through technical basics, search intent, page structure, internal linking, and authoritative content. Learn to avoid vanity metrics, map keywords to the customer journey, and use title and schema elements responsibly. The hands-on audit includes a prioritized optimization backlog.', 32],
      ['Paid Acquisition and Budgeting', '', 'Design campaigns around a precise offer and measurable outcome. Review audience targeting, ad structure, landing pages, bidding, attribution limitations, and budget allocation. Learn to calculate a target acquisition cost and evaluate campaigns without overclaiming causality.', 34],
      ['Email and Lifecycle Marketing', '', 'Create consent-based lifecycle journeys for subscribers and customers. Learn segmentation, welcome sequences, behavioral triggers, deliverability, testing, and preference management. You will plan a high-value nurture sequence with clear criteria for who receives each message.', 26],
      ['Analytics, Attribution, and Dashboards', '', 'Turn traffic and campaign data into decisions. Define a measurement plan, events, conversion windows, and key metrics. Learn the limitations of click attribution and the difference between descriptive, diagnostic, predictive, and prescriptive analysis.', 29],
      ['Experimentation and Growth Planning', '', 'Create a rigorous hypothesis, choose an experimental unit, estimate sample size, and define guardrail metrics. Learn common analysis mistakes and how to maintain an evidence backlog. Finish with a 90-day growth plan that balances quick wins, strategic bets, and learning.', 35],
    ],
  },
  {
    instructorEmail: 'daniel.okafor@lms.example',
    title: 'Data Analytics with Python',
    chapterTitles: ['Analytical Foundations', 'Clean and Explore', 'Measure and Visualize', 'Integrate and Communicate'],
    description: 'Learn to collect, clean, explore, visualize, and communicate data using Python. This applied course uses realistic business datasets to teach pandas, exploratory analysis, statistical reasoning, SQL integration, visualization, and reproducible reporting. You will complete an analytics project that answers a real operational question and presents evidence responsibly.',
    thumbnail: 'https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=1200&q=85',
    lessons: [
      ['The Analytical Workflow', '', 'Set up a reproducible Python environment and learn the cycle from question and data acquisition to cleaning, analysis, visualization, interpretation, and communication. Establish naming, notebook, and documentation conventions that make work easier to review and maintain.', 22],
      ['Python and Pandas Fundamentals', '', 'Work with Series and DataFrames, indexing, filtering, sorting, grouping, joining, reshaping, and missing values. Learn to inspect data before analysis and validate assumptions about keys and row grain. The first exercise creates a clean monthly sales dataset.', 34],
      ['Data Quality and Cleaning', '', 'Identify duplicates, invalid categories, unit differences, outliers, and parsing errors. Develop rules that are explicit and testable, distinguish cleaning from transformation, and preserve a trace of the original data. Practice combining messy product and customer exports.', 36],
      ['Exploratory Data Analysis', '', 'Use descriptive statistics, distributions, correlations, segmentation, and visual inspection to find patterns worth investigating. Learn to formulate hypotheses and avoid confusing correlation with causation. Build a complete exploratory report for a subscription business.', 38],
      ['Business Metrics and Statistical Thinking', '', 'Define metrics consistently, choose denominators carefully, and understand uncertainty, confidence intervals, sample size, and practical significance. Learn to analyze conversion, retention, revenue, and cohort metrics without hiding important comparability issues.', 40],
      ['Data Visualization that Communicates', '', 'Choose visual encodings for the question, eliminate chart junk, annotate important changes, and design accessible charts. Learn when to use line, bar, scatter, distribution, and table views. Build a management dashboard that tells a clear but accurate story.', 31],
      ['SQL and Python Together', '', 'Read data from relational databases, validate joins, push appropriate filtering into SQL, and keep larger datasets manageable in pandas. Learn primary and foreign key behavior, aggregation semantics, and how to document assumptions at the integration boundary.', 35],
      ['Presenting and Automating an Analysis', '', 'Package findings for decision-makers with an executive summary, evidence, limitations, and recommended action. Refactor the analysis into a repeatable script or notebook and add basic validation. Finish with a concise stakeholder presentation.', 30],
    ],
  },
];

async function seed() {
  if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not configured');

  await mongoose.connect(process.env.MONGO_URI);
  console.log(`Seeding MongoDB: ${mongoose.connection.host}`);

  const instructorMap = new Map();
  for (const instructor of instructors) {
    let user = await User.findOne({ email: instructor.email });
    if (!user) {
      user = await User.create(instructor);
    } else {
      user.name = instructor.name;
      await user.save();
    }
    instructorMap.set(instructor.email, user._id);
  }

  let inserted = 0;
  let updated = 0;
  for (const course of courses) {
    const lessons = course.lessons.map(([title, videoUrl, content, duration], index) => ({
      title,
      videoUrl,
      content,
      duration,
      order: index,
      chapterTitle: course.chapterTitles[Math.floor(index / 2)],
      subchapterTitle: index % 2 === 0 ? 'Core concepts and framework' : 'Applied practice and reflection',
      objectives: [
        `Understand the central concepts in ${title}`,
        'Apply the lesson framework to a realistic scenario',
        'Recognize common mistakes and practical implementation tradeoffs',
      ],
      keyTakeaways: [
        'Start with a clear question and explicit assumptions.',
        'Use evidence and documented decisions rather than guesswork.',
        'Translate the lesson into an observable action or deliverable.',
      ],
    }));

    const values = {
      title: course.title,
      description: course.description,
      thumbnail: course.thumbnail,
      instructor: instructorMap.get(course.instructorEmail),
      lessons,
    };

    const existing = await Course.findOne({ title: course.title });
    if (existing) {
      existing.set(values);
      await existing.save();
      updated += 1;
    } else {
      await Course.create(values);
      inserted += 1;
    }
  }

  console.log(`Seed complete: ${inserted} courses inserted, ${updated} courses updated.`);
  await mongoose.disconnect();
}

seed().catch(async (error) => {
  console.error(`Seed failed: ${error.message}`);
  await mongoose.disconnect();
  process.exit(1);
});
