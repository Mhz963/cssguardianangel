// Practice questions for the CSS interview (viva voce). Written as typical themes, not as questions from any real panel.

export const INTERVIEW_CATEGORIES = [
  {
    id: 'about',
    label: 'About you',
    tip: 'Keep it to about a minute. Link your background, studies and choices to the service you want, with one real example.',
    questions: [
      'Tell us about yourself.',
      'Why do you want to join the civil service?',
      'Why did you choose your optional subjects?',
      'What is your greatest strength, and how has it helped you?',
      'What is one weakness you are working on?',
      'Which group is your first preference, and why?',
      'What will you do if you are not allocated your preferred group?',
      'Tell us about a time you led a team.',
      'What do you do in your free time?',
      'Who is your role model, and what have you learnt from them?',
    ],
  },
  {
    id: 'pakistan',
    label: 'Pakistan affairs',
    tip: 'Give a balanced view: the issue, its causes, what has been tried, and two or three practical steps. Use a fact or figure if you are sure of it.',
    questions: [
      'What are the three biggest challenges facing Pakistan today?',
      'How can Pakistan improve its tax-to-GDP ratio?',
      'What did the 18th Amendment change, and how has it worked in practice?',
      'How can civil service reform improve service delivery?',
      'What should be done about Pakistan’s energy circular debt?',
      'How can local governments be made more effective?',
      'What role can CPEC play in Pakistan’s economy?',
      'How should Pakistan manage its water crisis?',
      'What can be done to improve the quality of public schools?',
      'How can Pakistan bring more of the informal economy into the tax net?',
    ],
  },
  {
    id: 'current',
    label: 'Current affairs',
    tip: 'Show you follow the news. Start with what happened, then what it means for Pakistan, then your own reasoned view.',
    questions: [
      'Which recent news story concerned you most, and why?',
      'How is climate change affecting Pakistan, and what should we do?',
      'What is your view on the role of social media in politics?',
      'How should Pakistan respond to rising inflation?',
      'What does the IMF programme mean for ordinary citizens?',
      'How can Pakistan attract more foreign investment?',
      'What is your view on artificial intelligence in government services?',
      'How should the state deal with misinformation?',
    ],
  },
  {
    id: 'ir',
    label: 'International relations',
    tip: 'Speak like a diplomat: calm, balanced and focused on Pakistan’s interests. Avoid strong language about any country.',
    questions: [
      'How would you describe Pakistan’s relations with China?',
      'How can Pakistan balance its ties with the United States and China?',
      'What should Pakistan’s policy be towards Afghanistan?',
      'How can Pakistan strengthen its relations with the Gulf countries?',
      'What is the importance of the Kashmir issue in Pakistan’s foreign policy?',
      'How effective is the United Nations today?',
      'What does regional connectivity mean for Pakistan?',
      'How can Pakistan use economic diplomacy better?',
    ],
  },
  {
    id: 'situational',
    label: 'Situations and ethics',
    tip: 'Follow the law first, stay calm, protect the public, and explain each step you would take. Honesty matters more than a clever answer.',
    questions: [
      'As an Assistant Commissioner, a protest blocks a main road. What do you do?',
      'Your senior asks you to do something you believe is against the rules. How do you respond?',
      'A relative asks you for a favour in a matter you are handling. What do you do?',
      'A flood is expected in your district in 48 hours. What are your first steps?',
      'You find that a colleague is taking bribes. What will you do?',
      'A journalist publishes a false story about your office. How do you respond?',
      'Two communities in your area are close to a clash. How do you handle it?',
      'You have a small budget and two urgent needs: a school and a clinic. How do you decide?',
    ],
  },
  {
    id: 'general',
    label: 'General knowledge',
    tip: 'If you do not know, say so honestly and briefly. A calm “I am not sure, but…” is better than guessing.',
    questions: [
      'What is the difference between a federal and a unitary system?',
      'What does the Constitution say about the right to education?',
      'What are the main functions of the Election Commission of Pakistan?',
      'What is the difference between fiscal and monetary policy?',
      'Name the provinces of Pakistan and one key issue in each.',
      'What is the role of the Council of Common Interests?',
      'What are the Sustainable Development Goals?',
      'What is the difference between the Senate and the National Assembly?',
    ],
  },
]

export const ALL_QUESTIONS = INTERVIEW_CATEGORIES.flatMap((c) =>
  c.questions.map((text, i) => ({ id: `${c.id}-${i + 1}`, category: c.id, text })),
)

export const QUESTION_BY_ID = Object.fromEntries(ALL_QUESTIONS.map((q) => [q.id, q]))
export const CATEGORY_BY_ID = Object.fromEntries(INTERVIEW_CATEGORIES.map((c) => [c.id, c]))
