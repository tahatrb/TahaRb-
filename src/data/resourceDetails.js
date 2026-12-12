
export const resourceDetails = {
  chatgpt: {
    tagline: "An AI assistant for thinking, writing, learning, and building",
    introduction:
      "ChatGPT is an AI assistant that can help you brainstorm ideas, explain difficult topics, draft content, analyze information, and work through coding problems. It is most useful when you give it a clear goal, relevant context, and feedback on the result.",
    bestFor: [
      "Writers who need outlines, first drafts, editing, or fresh ideas.",
      "Students who want concepts explained in simpler language.",
      "Developers who need help understanding code, debugging, or planning features.",
      "Entrepreneurs who want to explore business ideas and organize their work.",
    ],
    features: [
      {
        title: "Writing and brainstorming",
        description:
          "Generate outlines, compare approaches, improve wording, and turn rough ideas into structured drafts.",
      },
      {
        title: "Learning and explanations",
        description:
          "Ask follow-up questions, request examples, and explore a subject at your own pace.",
      },
      {
        title: "Coding assistance",
        description:
          "Discuss architecture, understand errors, review snippets, and work through implementation steps.",
      },
      {
        title: "Files and data",
        description:
          "Where supported by your plan and available tools, upload files or analyze data to extract useful information.",
      },
    ],
    gettingStarted: [
      "Open ChatGPT and describe the task you want to complete.",
      "Include context, your audience, and any constraints that matter.",
      "Ask for a specific format, such as a checklist, table, outline, or code example.",
      "Review the response, verify important facts, and refine it with follow-up questions.",
    ],
    examplePrompt:
      "I am building a resource directory with Astro. Explain how to add a new feature, give me the complete file, and list the steps to test it without breaking my existing pages.",
    limitations: [
      "AI responses can contain incorrect facts or code, so verify important results.",
      "Feature availability and usage limits vary by plan and can change.",
      "Avoid sharing passwords, private customer information, or other sensitive data unnecessarily.",
    ],
    pricingNote:
      "A free option is available. Paid plans provide additional access and features; check the official pricing page for current details.",
    officialUrl: "https://chatgpt.com/",
    pricingUrl: "https://openai.com/chatgpt/pricing",
    related: ["canva", "notion", "vscode"],
  },

  canva: {
    tagline: "A visual design platform for content, documents, and marketing",
    introduction:
      "Canva is an online design platform that helps people create visual content without needing to build every design from scratch. Templates, a drag-and-drop editor, and media assets make it useful for social posts, presentations, flyers, menus, and other branded materials.",
    bestFor: [
      "Small businesses creating promotional graphics and menus.",
      "Content creators designing posts, thumbnails, and presentations.",
      "Freelancers preparing client-facing visual materials.",
      "Teams that need to collaborate on designs and share editable projects.",
    ],
    features: [
      {
        title: "Templates and layouts",
        description:
          "Start from a template and customize the text, imagery, spacing, and visual style for your project.",
      },
      {
        title: "Brand consistency",
        description:
          "Use a consistent color palette, typography, and visual language across your designs.",
      },
      {
        title: "Print and digital exports",
        description:
          "Prepare assets for online sharing or export supported formats for printing and distribution.",
      },
      {
        title: "AI-assisted design",
        description:
          "Use available AI tools to help generate or refine content and designs. Access depends on the feature and plan.",
      },
    ],
    gettingStarted: [
      "Choose the type of design you need, such as a menu, poster, or social post.",
      "Select a suitable template or start with a blank design.",
      "Replace placeholder content with your own text, images, and brand colors.",
      "Check alignment, readability, image quality, and dimensions before exporting.",
    ],
    examplePrompt:
      "Design a premium A4 portrait menu for a Moroccan café using deep navy, black, and gold. Organize the dishes into clear sections, make prices easy to scan, and keep the layout readable when printed.",
    limitations: [
      "Some templates, media assets, and editing tools require a paid plan.",
      "AI features and their usage allowances vary by plan.",
      "For professional printing, confirm the printer's required dimensions, bleed, color settings, and file format.",
    ],
    pricingNote:
      "Canva offers a free plan and paid plans. Check the official pricing page for current features and prices.",
    officialUrl: "https://www.canva.com/",
    pricingUrl: "https://www.canva.com/pricing/",
    related: ["chatgpt", "figma", "unsplash"],
  },
};
