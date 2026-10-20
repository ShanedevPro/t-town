// One-time migration seed and local QA samples. Never a runtime fallback.
export const INITIAL_SUPPORTERS = [
  { id: 'tsinghua-xlab', name: {zh:'示例社区',en:'Example community'}, introduction:{zh:'虚构示例项目',en:'Fictional sample project'}, contribution:{zh:'请替换为你自己的内容。',en:'Replace with your own content.'}, website:'https://example.invalid/community', logo:'/ai-town/assets/examples/partner.svg' },
  { id: 'wjark', name: {zh:'示例工具',en:'Example tools'}, introduction:{zh:'虚构示例项目',en:'Fictional sample project'}, contribution:{zh:'请替换为你自己的内容。',en:'Replace with your own content.'}, website:'https://example.invalid/tools', logo:'/ai-town/assets/examples/partner.svg' },
  { id: 'alibaba-cloud', name: {zh:'示例主机',en:'Example hosting'}, introduction:{zh:'虚构示例项目',en:'Fictional sample project'}, contribution:{zh:'请替换为你自己的内容。',en:'Replace with your own content.'}, website:'https://example.invalid/hosting', logo:'/ai-town/assets/examples/partner.svg' },
] as const;
