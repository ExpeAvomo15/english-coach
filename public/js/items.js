// Item bank for the adaptive English placement test (CEFR A2–C2).
// level: 1=A2, 2=B1, 3=B2, 4=C1, 5=C2
// register: 'coloquial' | 'ejecutivo' | 'tecnico' | 'entrevista'
export const ITEMS = {
  listening: [
    // ---------- A2 ----------
    {
      id: 'L1a', level: 1, register: 'coloquial',
      lines: [
        { s: 'A', t: "Hey, are you coming to lunch with us? We're going to the Mexican place on Fifth." },
        { s: 'B', t: "I'd love to, but I have a call at twelve-thirty. Can you get me a burrito? I'll pay you back." },
        { s: 'A', t: "Sure, no problem." },
      ],
      question: "Why isn't B going to lunch?",
      options: ["He doesn't like Mexican food", "He has a call at 12:30", "He already ate", "He doesn't have any money"],
      answer: 1,
      explain: "B dice que tiene una llamada a las doce y media, por eso pide que le traigan un burrito.",
    },
    {
      id: 'L1b', level: 1, register: 'ejecutivo',
      lines: [
        { s: 'A', t: "Hi Carlos, this is Linda from the finance team. The meeting with the directors is moving from Tuesday to Thursday at ten. Same room. Please bring the budget slides. Thanks!" },
      ],
      question: "What changed?",
      options: ["The room", "Who is presenting", "The topic of the meeting", "The day of the meeting"],
      answer: 3,
      explain: "La reunión pasa de martes a jueves; la sala sigue siendo la misma.",
    },
    {
      id: 'L1c', level: 1, register: 'tecnico',
      lines: [
        { s: 'A', t: "Quick update from me. Yesterday I fixed the login bug. Today I'm working on the tests for the chatbot. No blockers." },
        { s: 'B', t: "Great, thanks. Maria, you're next." },
      ],
      question: "What is A doing today?",
      options: ["Working on tests for the chatbot", "Fixing the login bug", "Meeting with Maria", "Waiting for help with a blocker"],
      answer: 0,
      explain: "El bug de login lo arregló ayer; hoy trabaja en los tests del chatbot.",
    },
    // ---------- B1 ----------
    {
      id: 'L2a', level: 2, register: 'coloquial',
      lines: [
        { s: 'A', t: "So how do you know Priya?" },
        { s: 'B', t: "We worked together at a fintech startup a few years ago. She's actually the one who convinced me to get into machine learning." },
        { s: 'A', t: "No way! Same here, sort of. She gave a talk at my old company, and I signed up for an online course the next week." },
        { s: 'B', t: "Ha! She should get a commission." },
      ],
      question: "What do A and B have in common?",
      options: ["They both worked at a fintech startup", "They both took the same online course", "Priya influenced both of them to get into machine learning", "They both work with Priya now"],
      answer: 2,
      explain: "Ambos empezaron en machine learning gracias a Priya, aunque de formas distintas.",
    },
    {
      id: 'L2b', level: 2, register: 'ejecutivo',
      lines: [
        { s: 'A', t: "Before we wrap up, I want to be clear about next steps. The pilot will run for six weeks in two branches. If the results look good, we'll present them to the board in March. Daniel, can you send the summary by Friday?" },
        { s: 'B', t: "Sure, I'll have it to everyone by end of day Friday." },
      ],
      question: "What will happen if the pilot is successful?",
      options: ["The results will be presented to the board in March", "It will run for six more weeks", "Daniel will lead the project", "All branches will join immediately"],
      answer: 0,
      explain: "A dice que si los resultados son buenos se presentarán al consejo en marzo.",
    },
    {
      id: 'L2c', level: 2, register: 'tecnico',
      lines: [
        { s: 'A', t: "The chatbot is way too slow. Users are waiting about eight seconds for an answer." },
        { s: 'B', t: "I think the problem is that we call the model three times for every question. If we combine the first two steps into one call, we could cut the time almost in half." },
        { s: 'A', t: "Okay, let's try that this sprint." },
      ],
      question: "What does B suggest?",
      options: ["Using a bigger, faster model", "Adding more servers", "Waiting until next sprint to decide", "Combining steps to make fewer model calls"],
      answer: 3,
      explain: "B propone unir los dos primeros pasos en una sola llamada al modelo para reducir la latencia.",
    },
    // ---------- B2 ----------
    {
      id: 'L3a', level: 3, register: 'entrevista',
      lines: [
        { s: 'A', t: "So, walk me through a project you're proud of." },
        { s: 'B', t: "Sure. Last year I built an internal assistant for a bank's compliance team. They were spending hours searching through policy documents. We used retrieval-augmented generation, so every answer cited the source paragraph. That was key, because the compliance officers didn't trust anything they couldn't verify. Within three months, the average search time dropped from about forty minutes to under five." },
      ],
      question: "According to B, why was citing sources so important?",
      options: ["It made the system much faster", "It was a legal requirement for banks", "The compliance officers would only trust answers they could check", "It reduced the cost per query"],
      answer: 2,
      explain: "B explica que los responsables de compliance no se fiaban de nada que no pudieran verificar.",
    },
    {
      id: 'L3b', level: 3, register: 'coloquial',
      lines: [
        { s: 'A', t: "How was the offsite? I heard it was in the middle of nowhere." },
        { s: 'B', t: "Oh, it was something. The views were amazing, but the Wi-Fi was basically nonexistent, so half the team spent every break walking up a hill to get one bar of signal." },
        { s: 'A', t: "Sounds like a team-building exercise in itself." },
        { s: 'B', t: "Honestly, it kind of was. We actually talked to each other for once." },
      ],
      question: "How does B feel about the offsite overall?",
      options: ["Completely negative because of the Wi-Fi", "Mixed, but with a positive side he didn't expect", "Bored because nothing happened", "Angry at the organizers"],
      answer: 1,
      explain: "Se queja del Wi-Fi, pero reconoce que gracias a eso el equipo habló de verdad: valoración mixta con lado positivo.",
    },
    {
      id: 'L3c', level: 3, register: 'ejecutivo',
      lines: [
        { s: 'A', t: "I've looked at the proposal, and I like the direction. My concern is the timeline. You're asking for production in eight weeks, and our security review alone usually takes four." },
        { s: 'B', t: "That's fair. What if we split it? We launch an internal version first, which needs a lighter review, and then go to customers once security signs off." },
        { s: 'A', t: "That could work. Put together a revised plan and we'll discuss it Thursday." },
      ],
      question: "What is the director's main concern?",
      options: ["The timeline is too tight given the security review", "She doesn't like the overall direction", "The budget needs to be reduced", "Customers aren't ready for the product"],
      answer: 0,
      explain: "Le gusta la dirección, pero ocho semanas no encajan con una revisión de seguridad que ya dura cuatro.",
    },
    // ---------- C1 ----------
    {
      id: 'L4a', level: 4, register: 'tecnico',
      lines: [
        { s: 'A', t: "I'm not saying the multi-agent design is wrong, but I'd like to understand what we're getting for the extra complexity. Right now we've got a planner, three specialist agents, and a critic, and every request touches all of them." },
        { s: 'B', t: "The idea was modularity. Each agent can be evaluated and improved on its own." },
        { s: 'A', t: "Sure, in theory. But our p95 latency has tripled, and on the evals the single-agent baseline with good tools is within two points on accuracy. So my question is whether we're optimizing for the architecture diagram or for the user." },
        { s: 'B', t: "Okay, that's fair. Let me rerun the comparison on the harder test set before we decide." },
      ],
      question: "What is A implying?",
      options: ["The team should add more specialist agents", "B's evaluation results are probably wrong", "Latency matters less than accuracy", "The extra complexity may not be worth it for users"],
      answer: 3,
      explain: "A sugiere que la latencia triplicada no compensa una mejora de precisión casi nula frente al agente único.",
    },
    {
      id: 'L4b', level: 4, register: 'ejecutivo',
      lines: [
        { s: 'A', t: "Thanks for walking us through the numbers. I'll be honest, it's an interesting idea, but I'm not sure it's the right time. The core banking migration is eating up most of the budget this year, and the board is pretty allergic to anything that sounds experimental right now." },
        { s: 'B', t: "Understood. Would it help if we framed it as a cost-reduction initiative rather than an innovation project? The pilot alone would cut manual review hours by about thirty percent." },
        { s: 'A', t: "Now that's a much easier conversation to have. Send me something I can forward." },
      ],
      question: "Why does A become more receptive?",
      options: ["B offers a lower price", "B reframes the project around saving money", "The core banking migration has been cancelled", "The board has asked for more innovation"],
      answer: 1,
      explain: "Al presentarlo como ahorro de costes en vez de innovación, encaja con un consejo reacio a lo experimental.",
    },
    {
      id: 'L4c', level: 4, register: 'coloquial',
      lines: [
        { s: 'A', t: "So you're the agents guy, right? Everyone keeps telling me I've gotta talk to you." },
        { s: 'B', t: "Ha, guilty. Though “agents guy” makes it sound way cooler than it is. Most days I'm just figuring out why something called the same tool four times in a row." },
        { s: 'A', t: "Honestly, that's kinda reassuring. Our vendor keeps pitching “fully autonomous agents” like it's magic." },
        { s: 'B', t: "Yeah... I'd take that pitch with a grain of salt. Ask them what happens when it fails. If they don't have a good answer, that tells you a lot." },
      ],
      question: "What is B's attitude toward the vendor's pitch?",
      options: ["Skeptical: he suggests testing their claims about failures", "Enthusiastic: he thinks autonomous agents are ready", "Indifferent: he doesn't care about vendors", "Hostile: he says the vendor is lying"],
      answer: 0,
      explain: "“Take it with a grain of salt” indica escepticismo, y propone preguntar por los fallos.",
    },
    // ---------- C2 ----------
    {
      id: 'L5a', level: 5, register: 'ejecutivo',
      lines: [
        { s: 'A', t: "So, how did the steering committee go?" },
        { s: 'B', t: "Well, let's just say it wasn't the victory lap we were hoping for. The CFO spent twenty minutes on slide three, and not because she loved it." },
        { s: 'A', t: "Ouch. The cost projections?" },
        { s: 'B', t: "Bingo. She wanted to know why inference costs scale linearly with users when we'd promised “economies of scale.” Which, to be fair, is a fair question. Somebody on our side may have gotten a little creative with the deck." },
        { s: 'A', t: "So are we dead in the water?" },
        { s: 'B', t: "Not quite. She didn't kill it. She asked for a revised business case in two weeks. Which, coming from her, is practically a standing ovation." },
      ],
      question: "What does B mean by “practically a standing ovation”?",
      options: ["The CFO literally applauded the team", "The project was cancelled, and B is joking about it", "Given the CFO's usual style, asking for a revision is a good sign", "The project was approved without changes"],
      answer: 2,
      explain: "Es ironía: viniendo de una CFO tan dura, pedir una revisión en lugar de cancelar es casi un elogio.",
    },
    {
      id: 'L5b', level: 5, register: 'tecnico',
      lines: [
        { s: 'A', t: "Look, I'm not gonna die on this hill, but I'm kinda nervous about shipping the new reranker on Friday." },
        { s: 'B', t: "The offline evals look great, though. Recall at ten is up six points." },
        { s: 'A', t: "Right, and I'm not knocking that. It's just, our offline set was built from last year's queries, and product has since launched two features that change how people ask things. So “up six points” on a stale distribution is... I mean, it's something, but I wouldn't bet the quarter on it." },
        { s: 'B', t: "So you're saying run a shadow deployment first?" },
        { s: 'A', t: "I'm saying I'd sleep a lot better if we did. A week of shadow traffic, compare against live, then flip the switch." },
      ],
      question: "What is A's main concern?",
      options: ["Recall at ten actually went down", "The product team opposes the launch", "He wants to be the one who deploys it", "The offline test set may not reflect how users ask questions now"],
      answer: 3,
      explain: "A teme que el conjunto de evaluación esté desactualizado (“stale distribution”) respecto a las consultas reales.",
    },
    {
      id: 'L5c', level: 5, register: 'entrevista',
      lines: [
        { s: 'A', t: "I see you left your last role after only eleven months. Can you tell me a bit about that?" },
        { s: 'B', t: "Sure. When I joined, the plan was to build out an ML platform team. About four months in, there was a reorg, and the platform work got, let's say, “deprioritized indefinitely.” I spent the next several months maintaining dashboards. I learned a lot about stakeholder management, honestly, but I realized I wasn't going to be doing the kind of engineering I wanted for the foreseeable future. So rather than coast, I decided to make a move." },
      ],
      question: "What is B implying about the reorg?",
      options: ["It gave him more engineering work", "The platform project was effectively cancelled, even if nobody said so directly", "He was asked to lead the reorganization", "It happened because of his performance"],
      answer: 1,
      explain: "“Deprioritized indefinitely” es un eufemismo: el proyecto quedó cancelado en la práctica.",
    },
  ],

  reading: [
    // ---------- A2 ----------
    {
      id: 'R1a', level: 1, register: 'ejecutivo',
      passage: "Hi team,\n\nOur monthly meeting with the client is on Monday at 9:00 a.m. Please send me your updates by Friday at 3:00 p.m. so I can prepare the slides. If you can't come on Monday, let me know before Friday.\n\nThanks,\nSarah",
      question: "What does Sarah need by Friday afternoon?",
      options: ["The slides", "Your updates", "The client's report", "A new meeting time"],
      answer: 1,
      explain: "Sarah pide las actualizaciones antes del viernes a las 15:00 para preparar ella las diapositivas.",
    },
    {
      id: 'R1b', level: 1, register: 'tecnico',
      passage: "Heads up: the test server will be down on Saturday from 8 a.m. to 12 p.m. for an update. You can still use the production server, but please don't run big jobs there. If you have any questions, message me here. – Tom",
      question: "What should people avoid on Saturday morning?",
      options: ["Asking Tom questions", "Using Slack", "Running big jobs on the production server", "Working on Saturday"],
      answer: 2,
      explain: "Tom pide no lanzar trabajos grandes en producción mientras el servidor de pruebas está caído.",
    },
    {
      id: 'R1c', level: 1, register: 'coloquial',
      passage: "Hi everyone! Friday is Ana's last day, so we're having drinks after work at The Blue Door, the bar next to the office. We start at 6. Food is on the company! Please reply by Wednesday so we can book a table.",
      question: "Why should people reply by Wednesday?",
      options: ["To pay for their food", "To get the bar's address", "To send a gift to Ana", "So a table can be reserved"],
      answer: 3,
      explain: "Piden respuesta antes del miércoles para poder reservar mesa (“book a table”).",
    },
    // ---------- B1 ----------
    {
      id: 'R2a', level: 2, register: 'tecnico',
      passage: "Incident summary – March 12\n\nBetween 14:05 and 14:50, about 20% of users could not log in to the mobile banking app. The cause was an expired security certificate on one of our authentication servers. The certificate was renewed at 14:45, and service returned to normal shortly after. No customer data was affected. To prevent this from happening again, we will add automatic alerts 30 days before any certificate expires.",
      question: "What will the team do to prevent future problems?",
      options: ["Set up alerts that warn before certificates expire", "Replace all the authentication servers", "Contact every affected customer", "Move the app to a new provider"],
      answer: 0,
      explain: "La medida preventiva es crear alertas automáticas 30 días antes de que caduque un certificado.",
    },
    {
      id: 'R2b', level: 2, register: 'ejecutivo',
      passage: "Hi Javier,\n\nThanks for the demo yesterday. The team was impressed, especially by how quickly the assistant found information in our loan contracts. However, before we can move forward, our legal department needs to understand where the data is stored and who can access it. Could you send us a short document explaining this? Once legal approves, we'd like to start a pilot in the mortgage department.\n\nBest,\nKaren",
      question: "What must happen before the pilot starts?",
      options: ["Javier must give another demo", "The legal department must approve how the data is handled", "The mortgage team must be trained", "Karen must sign the contract"],
      answer: 1,
      explain: "El piloto empezará solo cuando legal apruebe dónde se guardan los datos y quién accede.",
    },
    {
      id: 'R2c', level: 2, register: 'entrevista',
      passage: "We're looking for an AI Engineer to join our growing team in Austin (hybrid, 3 days a week in the office). You'll design and build LLM-based tools for our banking clients. You should have at least three years of experience with Python and some experience with cloud platforms. Experience in financial services is a plus, but not required. We offer flexible hours and a yearly training budget.",
      question: "Which statement is true?",
      options: ["You must have worked in banking before", "The job is fully remote", "Banking experience is helpful but optional", "Less than three years of Python is enough"],
      answer: 2,
      explain: "“A plus, but not required” significa que la experiencia en finanzas suma pero no es obligatoria.",
    },
    // ---------- B2 ----------
    {
      id: 'R3a', level: 3, register: 'tecnico',
      passage: "Design note: caching strategy for the advisor assistant.\n\nCurrently, every user question triggers a full retrieval and generation cycle, even when it is nearly identical to one asked minutes earlier. Our logs show that roughly 35% of daily questions are near-duplicates, mostly about fees, card limits, and opening hours. We propose a semantic cache: incoming questions are embedded and compared with recent ones, and if similarity exceeds a threshold, the stored answer is returned. The main risk is serving an outdated or slightly wrong answer, so cached entries will expire after 24 hours and will never be used for questions involving a customer's personal account data.",
      question: "What is the main purpose of the proposal?",
      options: ["To improve the accuracy of answers about fees", "To store customers' personal data more securely", "To replace retrieval completely", "To avoid repeating expensive work for similar questions"],
      answer: 3,
      explain: "La caché semántica busca no repetir todo el ciclo de recuperación y generación para preguntas casi idénticas.",
    },
    {
      id: 'R3b', level: 3, register: 'ejecutivo',
      passage: "To: Retail Banking Leadership\nSubject: Q3 virtual assistant results\n\nIn Q3, the virtual assistant handled 1.2 million conversations, resolving 61% without human help, up from 48% in Q2. Customer satisfaction stayed flat at 4.1 out of 5. While the resolution rate is encouraging, we should be careful not to read too much into it: part of the increase comes from a change in how we count “resolved” conversations, which now includes cases where the customer simply stops replying. We recommend reviewing this definition before using the figure in external communications.",
      question: "What is the author's main caution?",
      options: ["Customer satisfaction has dropped", "The improvement may be partly due to a change in how it is measured", "The assistant handled fewer conversations than expected", "The results should be shared externally as soon as possible"],
      answer: 1,
      explain: "Advierte que parte de la mejora se debe a una nueva definición de “resuelto”, no a un avance real.",
    },
    {
      id: 'R3c', level: 3, register: 'coloquial',
      passage: "Mike: Anyone up for trying the new ramen place on Thursday?\nLucía: I'm in! Fair warning though, I've heard the line is insane at lunchtime.\nMike: Ugh, good point. What if we go at 11:30 and beat the crowd?\nRaj: 11:30 works, but I've got a hard stop at 12:30 for a client call.\nLucía: Perfect, that's plenty of time. I'll grab a table if I get there first.",
      question: "Why does Mike suggest 11:30?",
      options: ["To get there before it gets crowded", "Because Raj has a call at that time", "Because the restaurant opens then", "Because Lucía asked for it"],
      answer: 0,
      explain: "“Beat the crowd” significa llegar antes de que se llene.",
    },
    // ---------- C1 ----------
    {
      id: 'R4a', level: 4, register: 'tecnico',
      passage: "Postmortem: incorrect fee disclosures\n\nOn October 3, the customer-facing assistant told an estimated 340 users that international transfers were free of charge, when in fact a 1.5% fee applies. The root cause was not the model itself but the retrieval layer: a deprecated fee schedule from 2022 remained in the index because its metadata had never been updated to mark it as superseded. When both versions were retrieved, the model favored the older one, which happened to be more concisely worded. We have since purged deprecated documents and added a freshness filter. The deeper lesson, however, is organizational: no team clearly owned the lifecycle of documents in the index. Until that ownership is assigned, technical fixes will only address symptoms.",
      question: "What does the author consider the fundamental problem?",
      options: ["The model is inherently unreliable", "The transfer fee is too high", "Nobody clearly owned the documents in the index", "The freshness filter failed"],
      answer: 2,
      explain: "El autor dice que la lección de fondo es organizativa: nadie era responsable del ciclo de vida de los documentos.",
    },
    {
      id: 'R4b', level: 4, register: 'ejecutivo',
      passage: "Proposal: AI-assisted KYC review\n\nToday, our analysts spend an average of 45 minutes per corporate onboarding file, much of it cross-checking documents against public registries. We propose an agent that pre-fills the review checklist and flags discrepancies, with the analyst retaining final sign-off. We are not proposing to automate decisions; regulators have been clear that accountability must remain with a named individual, and frankly, we agree. What we are proposing is to give analysts back the time they currently spend copying data between screens. Based on a four-week pilot, we estimate a 40% reduction in handling time, which would let the team absorb next year's projected volume growth without additional hires.",
      question: "Which best describes the author's stance on automation?",
      options: ["Automation should assist analysts, who keep final responsibility", "Onboarding decisions should be fully automated", "AI should not be used until regulations change", "Automation is mainly a way to reduce headcount"],
      answer: 0,
      explain: "Defiende que la IA ayude al analista, que mantiene la firma final, sin automatizar decisiones.",
    },
    {
      id: 'R4c', level: 4, register: 'entrevista',
      passage: "Interview feedback – Senior AI Engineer candidate\n\nStrong on fundamentals; explained the trade-offs between fine-tuning and retrieval clearly and without hiding behind jargon. Good instincts on evaluation. When asked about a project that failed, however, the candidate spent most of the answer describing what other teams had done wrong and very little on what they would do differently. I'd want to see more ownership before recommending a senior role. Leaning no hire for senior; would support an offer at mid-level if the team has headcount.",
      question: "What is the interviewer's overall recommendation?",
      options: ["Hire for the senior role immediately", "Reject the candidate completely", "Run another technical test first", "Consider an offer at mid-level rather than senior"],
      answer: 3,
      explain: "No lo recomienda como senior por falta de “ownership”, pero apoyaría contratarlo a nivel intermedio.",
    },
    // ---------- C2 ----------
    {
      id: 'R5a', level: 5, register: 'ejecutivo',
      passage: "Memo: Use of generative AI in credit decisioning\n\nFollowing the latest supervisory guidance, several business units have asked whether LLM-based tools may be used in credit decisioning. The short answer is yes, but not in the way most of these requests envision. The guidance does not prohibit such tools; it does, however, require that any adverse decision be explainable to the applicant in specific terms. “The model considered your profile” will not suffice. Systems whose reasoning cannot be reconstructed after the fact are therefore, in practice if not in letter, unsuitable for the decision itself. They may, by contrast, be well suited to upstream tasks such as summarizing financial statements, extracting covenants, or drafting analyst notes, provided a human reviewer remains the decision-maker of record. Business units are encouraged to reframe their proposals accordingly. Proposals that position an LLM as the decision engine will be returned without review.",
      question: "Which best summarizes the memo?",
      options: ["LLMs are formally banned from all credit processes", "LLMs can support credit work, but explainability rules effectively exclude them from making the final decision", "The guidance requires credit decisions to be fully automated", "Business units should stop submitting AI proposals"],
      answer: 1,
      explain: "No están prohibidos, pero la exigencia de explicabilidad los descarta en la práctica como decisores finales.",
    },
    {
      id: 'R5b', level: 5, register: 'tecnico',
      passage: "RFC-112: Replace LLM-as-judge with pairwise human review for release gating\n\nMotivation. Our release gate currently relies on a single LLM judge scoring outputs on a 1–10 scale. Over the past two quarters, judge scores have climbed steadily while customer complaints have not fallen, an inconvenient divergence the current process has no mechanism to explain. Spot checks suggest the judge rewards verbosity and a confident tone, traits our newer prompts have, perhaps unsurprisingly, learned to produce. We are not arguing that automated evaluation is worthless; it remains indispensable for regression testing at scale. We are arguing that it is a poor sole arbiter of whether a release is better. Pairwise human review on a stratified sample of 200 conversations per release is slower and costlier, but it measures the thing we actually care about.",
      question: "What does the author suggest about the rising judge scores?",
      options: ["They show the product has clearly improved", "Customers now trust the judge more", "The system may be pleasing the judge rather than getting better for users", "Automated evaluation should be abandoned entirely"],
      answer: 2,
      explain: "Insinúa que los prompts han aprendido a agradar al juez (verbosidad, tono seguro) sin mejorar para el cliente.",
    },
    {
      id: 'R5c', level: 5, register: 'coloquial',
      passage: "Every few months, someone in a keynote announces that this is the year agents will “replace entire departments.” I've stopped rolling my eyes; it's bad for my neck. Don't get me wrong: the tools are genuinely impressive, and I build them for a living. But there's a gap between a demo that books a meeting and a system a bank will let anywhere near a customer's money, and that gap is mostly made of unglamorous things: audit logs, permission models, rollback plans, someone on call at 3 a.m. None of that makes it onto the keynote slide. So when a vendor tells you their agent is “production-ready,” by all means nod politely. Then ask to see the incident log. The length of the pause will tell you everything.",
      question: "What is the writer's attitude?",
      options: ["Dismissive of AI agents in general", "Enthusiastic about vendor claims", "Neutral and purely descriptive", "Impressed by the technology but skeptical of claims about production readiness"],
      answer: 3,
      explain: "Valora la tecnología (“genuinely impressive”) pero ironiza sobre el bombo de que esté lista para producción.",
    },
  ],

  vocabulary: [
    // ---------- A2 ----------
    { id: 'V1a', level: 1, register: 'coloquial', prompt: "I'm really tired. I think I'll ___ early tonight.", options: ["go to bed", "make bed", "do sleep", "take bed"], answer: 0, explain: "La expresión es “go to bed” (irse a la cama)." },
    { id: 'V1b', level: 1, register: 'ejecutivo', prompt: "Can we ___ a meeting for Tuesday afternoon?", options: ["make up", "schedule", "put", "take"], answer: 1, explain: "“Schedule a meeting” es programar una reunión." },
    { id: 'V1c', level: 1, register: 'tecnico', prompt: "Before we ___ the new version, we need to test it.", options: ["lunch", "throw", "fire", "launch"], answer: 3, explain: "“Launch” es lanzar un producto; “lunch” es el almuerzo." },
    { id: 'V1d', level: 1, register: 'coloquial', prompt: "Nice to ___ you! I'm Carlos, I work on the AI team.", options: ["know", "see", "meet", "find"], answer: 2, explain: "Al conocer a alguien se dice “Nice to meet you”, no “nice to know you”." },
    { id: 'V1e', level: 1, register: 'entrevista', prompt: "I have five years of ___ in software development.", options: ["experiences", "expert", "experiment", "experience"], answer: 3, explain: "“Experience” (trayectoria) es incontable y no lleva -s." },
    // ---------- B1 ----------
    { id: 'V2a', level: 2, register: 'coloquial', prompt: "I can't make it tonight, but can I ___ a rain check?", options: ["take", "have", "do", "make"], answer: 0, explain: "“Take a rain check” significa dejarlo para otra ocasión." },
    { id: 'V2b', level: 2, register: 'ejecutivo', prompt: "Let's ___ base next week to see how the project is going.", options: ["reach", "touch", "hit", "meet"], answer: 1, explain: "“Touch base” es ponerse en contacto brevemente para ver cómo va algo." },
    { id: 'V2c', level: 2, register: 'tecnico', prompt: "The new feature is ready. We're going to ___ it out to all users on Monday.", options: ["run", "put", "roll", "give"], answer: 2, explain: "“Roll out” es desplegar algo progresivamente a los usuarios." },
    { id: 'V2d', level: 2, register: 'ejecutivo', prompt: "Sorry, I didn't ___ your question. Could you repeat it?", options: ["catch", "take", "hold", "reach"], answer: 0, explain: "“Catch” en este contexto significa entender u oír bien." },
    { id: 'V2e', level: 2, register: 'entrevista', prompt: "In my current role, I'm ___ for the data pipeline and model deployment.", options: ["in charge", "charged", "manager", "responsible"], answer: 3, explain: "Se dice “responsible for” o “in charge of”, nunca “in charge for”." },
    // ---------- B2 ----------
    { id: 'V3a', level: 3, register: 'ejecutivo', prompt: "We're running out of time, so let's ___ to the chase: do we have the budget or not?", options: ["go", "cut", "get", "jump"], answer: 1, explain: "“Cut to the chase” es ir al grano." },
    { id: 'V3b', level: 3, register: 'tecnico', prompt: "We need to ___ the cost of this pipeline; we're spending way too much on API calls.", options: ["cut off", "cut up", "cut down on", "cut out of"], answer: 2, explain: "“Cut down on” significa reducir el consumo de algo." },
    { id: 'V3c', level: 3, register: 'coloquial', prompt: "Don't worry about the presentation. You're going to ___ it!", options: ["hammer", "fix", "hit", "nail"], answer: 3, explain: "“Nail it” significa hacerlo perfecto, bordarlo." },
    { id: 'V3d', level: 3, register: 'ejecutivo', prompt: "Can you ___ me in on what was decided at yesterday's meeting? I missed it.", options: ["fill", "put", "bring", "take"], answer: 0, explain: "“Fill someone in” es ponerle al día." },
    { id: 'V3e', level: 3, register: 'entrevista', prompt: "I'm a quick learner, so I'm confident I can get up to ___ with your tech stack quickly.", options: ["level", "pace", "speed", "track"], answer: 2, explain: "“Get up to speed” es ponerse al día o al nivel necesario." },
    // ---------- C1 ----------
    { id: 'V4a', level: 4, register: 'ejecutivo', prompt: "Adding another dashboard won't ___ the needle; we need to fix the onboarding flow.", options: ["push", "shift", "move", "turn"], answer: 2, explain: "“Move the needle” es lograr un impacto apreciable." },
    { id: 'V4b', level: 4, register: 'ejecutivo', prompt: "Let's not try to ___ the ocean. Start with one use case and expand from there.", options: ["boil", "drink", "empty", "cross"], answer: 0, explain: "“Boil the ocean” es intentar abarcar demasiado de una vez." },
    { id: 'V4c', level: 4, register: 'tecnico', prompt: "Your explanation of how the agent recovers from tool failures is a bit ___. Can you walk us through a concrete example?", options: ["handy", "hands-on", "second-hand", "hand-wavy"], answer: 3, explain: "“Hand-wavy” describe una explicación vaga, sin detalle concreto." },
    { id: 'V4d', level: 4, register: 'ejecutivo', prompt: "I'd like to ___ on that timeline. Eight weeks isn't realistic given the security review.", options: ["push up", "push back", "push over", "push off"], answer: 1, explain: "“Push back on” es cuestionar o resistirse a algo con argumentos." },
    { id: 'V4e', level: 4, register: 'coloquial', prompt: "I'd love to help with the hackathon, but I honestly don't have the ___ this month.", options: ["bandwidth", "broadband", "wavelength", "throughput"], answer: 0, explain: "“Bandwidth” se usa coloquialmente como capacidad o tiempo disponible." },
    // ---------- C2 ----------
    { id: 'V5a', level: 5, register: 'ejecutivo', prompt: "In a meeting in New York, your American director says: “Let's table this for now.” What does she mean?", options: ["Let's discuss this right away", "Let's postpone discussing this", "Let's put this at the top of the agenda", "Let's vote on this now"], answer: 1, explain: "En EE. UU. “table” significa aplazar un tema; en Reino Unido, en cambio, es ponerlo sobre la mesa." },
    { id: 'V5b', level: 5, register: 'tecnico', prompt: "We spent forty minutes ___ over the name of a config file while the real design issue went untouched.", options: ["gatekeeping", "firefighting", "bikeshedding", "rubber-stamping"], answer: 2, explain: "“Bikeshedding” es perder tiempo debatiendo detalles triviales en lugar de lo importante." },
    { id: 'V5c', level: 5, register: 'tecnico', prompt: "Be careful refactoring that module. It looks like legacy junk, but it's actually ___: half the billing system depends on it.", options: ["heavy-lifting", "high-maintenance", "top-heavy", "load-bearing"], answer: 3, explain: "“Load-bearing” describe algo del que depende mucho más de lo que parece, como un muro de carga." },
    { id: 'V5d', level: 5, register: 'ejecutivo', prompt: "Sharing customers' full transaction history with a third party is a ___ for our compliance team; they won't even discuss it.", options: ["non-starter", "no-brainer", "long shot", "game changer"], answer: 0, explain: "“A non-starter” es una propuesta inviable desde el principio." },
    { id: 'V5e', level: 5, register: 'coloquial', prompt: "After the third reorg this year, nobody's surprised anymore. At this point it's just par for the ___.", options: ["game", "course", "field", "track"], answer: 1, explain: "“Par for the course” significa lo normal o esperable (a menudo, algo negativo)." },
  ],

  grammar: [
    // ---------- A2 ----------
    { id: 'G1a', level: 1, register: 'coloquial', prompt: "I ___ with you. That restaurant is too expensive.", options: ["am agree", "agree", "am agreeing", "agreeing"], answer: 1, explain: "“Agree” es un verbo: se dice “I agree”, no “I am agree”." },
    { id: 'G1b', level: 1, register: 'tecnico', prompt: "The results ___ the quality of the data.", options: ["depend of", "depends on", "depend on", "are depending of"], answer: 2, explain: "Es “depend on” (no “of”), y con sujeto plural no lleva -s." },
    { id: 'G1c', level: 1, register: 'ejecutivo', prompt: "Could you ___ the new process?", options: ["explain to me", "explain me", "explain for me", "to explain me"], answer: 0, explain: "“Explain” necesita “to” antes de la persona: “explain to me”." },
    { id: 'G1d', level: 1, register: 'entrevista', prompt: "I ___ at this company since 2021.", options: ["work", "am working", "worked", "have worked"], answer: 3, explain: "Con “since” para algo que sigue vigente se usa el present perfect." },
    { id: 'G1e', level: 1, register: 'coloquial', prompt: "Most of the people on my team ___ remote.", options: ["is", "be", "is being", "are"], answer: 3, explain: "“People” es plural en inglés, así que va con “are”." },
    // ---------- B1 ----------
    { id: 'G2a', level: 2, register: 'tecnico', prompt: "If the model ___ too slow, we'll switch to a smaller one.", options: ["is", "will be", "would be", "was"], answer: 0, explain: "En el primer condicional, la parte con “if” va en presente, no en futuro." },
    { id: 'G2b', level: 2, register: 'entrevista', prompt: "I've been working as an AI engineer ___ three years.", options: ["since", "during", "for", "from"], answer: 2, explain: "Para una duración se usa “for”; “since” va con un punto de inicio." },
    { id: 'G2c', level: 2, register: 'ejecutivo', prompt: "The report ___ by the finance team last week.", options: ["prepared", "has prepared", "was preparing", "was prepared"], answer: 3, explain: "Es voz pasiva en pasado: “was prepared by”." },
    { id: 'G2d', level: 2, register: 'coloquial', prompt: "I'm not used to ___ up so early.", options: ["get", "getting", "got", "have got"], answer: 1, explain: "Tras “be used to” va el verbo en -ing." },
    { id: 'G2e', level: 2, register: 'ejecutivo', prompt: "She asked me ___ the proposal.", options: ["if I had finished", "if had I finished", "did I finish", "that I finished"], answer: 0, explain: "En estilo indirecto la pregunta no invierte el orden y retrocede el tiempo verbal." },
    // ---------- B2 ----------
    { id: 'G3a', level: 3, register: 'tecnico', prompt: "By the time we deploy, the team ___ the evaluation suite.", options: ["will finish", "will have finished", "finishes", "has finished"], answer: 1, explain: "“By the time” + futuro pide el futuro perfecto: acción terminada antes de ese momento." },
    { id: 'G3b', level: 3, register: 'ejecutivo', prompt: "If we ___ the risks earlier, we wouldn't have missed the deadline.", options: ["identified", "would identify", "had identified", "have identified"], answer: 2, explain: "Tercer condicional: “if” + past perfect, “would have” + participio." },
    { id: 'G3c', level: 3, register: 'tecnico', prompt: "The latency spike ___ caused by the cache. It was disabled during the whole incident.", options: ["can't have been", "must have been", "should have been", "might be"], answer: 0, explain: "Si la caché estaba desactivada, es imposible que fuera la causa: “can't have been”." },
    { id: 'G3d', level: 3, register: 'entrevista', prompt: "I'd rather ___ on a small team than at a large corporation.", options: ["to work", "working", "worked", "work"], answer: 3, explain: "“Would rather” va seguido del infinitivo sin “to”." },
    { id: 'G3e', level: 3, register: 'coloquial', prompt: "I'm really looking forward to ___ you at the conference.", options: ["see", "have seen", "seeing", "be seeing"], answer: 2, explain: "En “look forward to”, “to” es preposición y va seguida de -ing." },
    // ---------- C1 ----------
    { id: 'G4a', level: 4, register: 'ejecutivo', prompt: "Not only ___ the budget, but it also delivered two weeks early.", options: ["the project met", "the project did meet", "did the project meet", "met the project"], answer: 2, explain: "Tras “Not only” al inicio se invierte sujeto y auxiliar." },
    { id: 'G4b', level: 4, register: 'tecnico', prompt: "If we had chosen a vector store with metadata filtering, we ___ dealing with these permission leaks now.", options: ["wouldn't be", "won't be", "wouldn't have been", "hadn't been"], answer: 0, explain: "Condicional mixto: causa pasada con consecuencia presente (“wouldn't be ... now”)." },
    { id: 'G4c', level: 4, register: 'ejecutivo', prompt: "The regulator has recommended that every model decision ___ logged for at least five years.", options: ["is being", "will be", "to be", "be"], answer: 3, explain: "Tras “recommend that” se usa el subjuntivo: el verbo en forma base (“be”)." },
    { id: 'G4d', level: 4, register: 'tecnico', prompt: "___ worries me isn't the cost; it's the latency at peak hours.", options: ["That", "What", "Which", "It"], answer: 1, explain: "Oración escindida con “What”: “What worries me is/isn't...”." },
    { id: 'G4e', level: 4, register: 'entrevista', prompt: "Had I known about the data quality issues earlier, I ___ the timeline differently.", options: ["would have planned", "would plan", "had planned", "will have planned"], answer: 0, explain: "“Had I known” es un tercer condicional invertido, que pide “would have” + participio." },
    // ---------- C2 ----------
    { id: 'G5a', level: 5, register: 'ejecutivo', prompt: "It ___ that the pilot underestimated integration costs, though we're still validating the numbers.", options: ["is appearing", "would appear", "appears being", "would be appearing"], answer: 1, explain: "“It would appear that...” es una fórmula de atenuación (hedging) muy formal." },
    { id: 'G5b', level: 5, register: 'tecnico', prompt: "Under no circumstances ___ to call the payments API without human approval.", options: ["the agent should be allowed", "the agent is allowed", "should the agent be allowed", "should be the agent allowed"], answer: 2, explain: "Tras una expresión negativa al inicio (“Under no circumstances”) se invierte auxiliar y sujeto." },
    { id: 'G5c', level: 5, register: 'ejecutivo', prompt: "Were the board ___ the proposal, we would need to start hiring immediately.", options: ["approving", "approved", "approve", "to approve"], answer: 3, explain: "“Were + sujeto + to + infinitivo” es un condicional hipotético invertido y formal." },
    { id: 'G5d', level: 5, register: 'tecnico', prompt: "Little ___ that the “temporary” workaround would still be in production three years later.", options: ["did we know", "we knew", "we did know", "knew we"], answer: 0, explain: "“Little” al principio con sentido negativo exige inversión: “Little did we know”." },
    { id: 'G5e', level: 5, register: 'coloquial', prompt: "Honestly, I'd sooner work weekends than ___ another three-hour all-hands about “synergies.”", options: ["to sit through", "sit through", "sitting through", "sat through"], answer: 1, explain: "“Would sooner ... than” va con infinitivo sin “to” en ambas partes." },
  ],

  writing: [
    {
      id: 'W1', level: 2, register: 'ejecutivo',
      task: "Your business director asked for the pilot results by Friday, but one of the data sources arrived three days late. Write an email to her explaining the delay, proposing a new date, and saying what you CAN share by Friday.",
      hint_es: "Sé breve y directo: problema, impacto, nueva fecha y lo que sí puedes entregar ya.",
      minWords: 60, maxWords: 140,
    },
    {
      id: 'W2', level: 4, register: 'ejecutivo',
      task: "The Head of Retail Banking wants the new customer-facing AI assistant live in six weeks to support a marketing campaign. You believe it realistically needs twelve (security review, evaluations, compliance sign-off). Write an email pushing back diplomatically and proposing an alternative that still gives her a visible win for the campaign.",
      hint_es: "Reconoce su objetivo, explica el riesgo en términos de negocio y ofrece una alternativa concreta (p. ej., lanzamiento por fases).",
      minWords: 80, maxWords: 180,
    },
    {
      id: 'W3', level: 3, register: 'tecnico',
      task: "A product manager asks in Slack: “Why don't we just fine-tune a model on our policy documents instead of building RAG?” Write a reply explaining why you'd choose RAG for this use case, and when fine-tuning might make sense.",
      hint_es: "Menciona actualización de documentos, citas de fuentes, coste y cuándo sí conviene fine-tuning (estilo, formato, tareas muy específicas).",
      minWords: 60, maxWords: 150,
    },
    {
      id: 'W4', level: 5, register: 'tecnico',
      task: "Write the “Trade-offs and decision” section of a design doc for automating a bank's back-office reconciliation: a single agent with well-defined tools vs. a multi-agent architecture. Compare latency, cost, observability, failure modes, and auditability, state your decision, and say what evidence would make you revisit it.",
      hint_es: "Usa lenguaje preciso y matizado (hedging), justifica con criterios medibles y define condiciones de revisión.",
      minWords: 80, maxWords: 180,
    },
    {
      id: 'W5', level: 2, register: 'coloquial',
      task: "Yesterday at a tech meetup you met an engineer who works on AI agents at another company. Write a short, friendly LinkedIn message following up: remind them who you are, mention something you talked about, and suggest grabbing a coffee.",
      hint_es: "Tono cercano pero profesional; recuerda el contexto y propón un plan concreto.",
      minWords: 50, maxWords: 120,
    },
    {
      id: 'W6', level: 4, register: 'entrevista',
      task: "Answer this interview question in writing: “Tell me about a time you disagreed with a stakeholder. What happened, and what did you learn?”",
      hint_es: "Usa la estructura STAR (situación, tarea, acción, resultado) y muestra cómo discrepaste con tacto.",
      minWords: 80, maxWords: 180,
    },
  ],

  speaking: [
    {
      id: 'S1', level: 2, register: 'coloquial',
      prompt: "You're at a networking event and someone says: “So, what do you do?” Introduce yourself, explain your job in simple terms to someone who doesn't work in tech, and tell them about something you've enjoyed doing recently outside work.",
      hint_es: "Evita la jerga técnica, usa ejemplos cotidianos y termina con una pregunta para seguir la conversación.",
      seconds: 60,
    },
    {
      id: 'S2', level: 4, register: 'coloquial',
      prompt: "Over lunch, a colleague asks: “What's the worst demo you've ever been part of?” Tell the story of a project, demo, or work trip where something went wrong, the way you'd tell it to friends: set the scene, build up to what happened, and finish with how it turned out.",
      hint_es: "Narra con naturalidad: usa tiempos narrativos, conectores (“so”, “and then”, “turns out”) y algo de humor.",
      seconds: 90,
    },
    {
      id: 'S3', level: 3, register: 'ejecutivo',
      prompt: "In a weekly meeting, a business director asks why the AI pilot needs two more weeks. Explain the reason clearly, describe the impact of delaying versus launching on time, and propose two options for her to choose from.",
      hint_es: "Empieza por la conclusión, explica el motivo en términos de negocio y cierra con opciones claras.",
      seconds: 75,
    },
    {
      id: 'S4', level: 5, register: 'ejecutivo',
      prompt: "In a steering committee, a senior director proposes replacing first-line customer support with a fully autonomous AI agent by next quarter. Disagree tactfully: acknowledge the goal, explain the risks (regulatory, reputational, operational), propose a more realistic alternative, and close with a clear ask.",
      hint_es: "Usa fórmulas de desacuerdo diplomático (“I see where you're coming from, but...”) y termina con una petición concreta.",
      seconds: 90,
    },
    {
      id: 'S5', level: 3, register: 'tecnico',
      prompt: "Interview question: “Walk me through how you would design a RAG system for a bank's internal policy documents. What would you measure to know it's working?”",
      hint_es: "Estructura la respuesta: ingesta y chunking, recuperación, generación con citas, seguridad de accesos y métricas de evaluación.",
      seconds: 90,
    },
    {
      id: 'S6', level: 5, register: 'tecnico',
      prompt: "In an architecture review, a principal architect challenges your team's decision to use a smaller model with retrieval and caching instead of the largest frontier model: “Aren't we sacrificing quality to save money?” Defend the decision using latency, cost, and evaluation data, acknowledge its limitations, and explain what results would change your mind.",
      hint_es: "Defiende con datos, reconoce los límites con matices (“That's a fair point, and...”) y define criterios objetivos para reconsiderar.",
      seconds: 90,
    },
  ],
};
