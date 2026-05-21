export interface GrafanaPanelConfig {
  title: string;
  src: string;
  height?: number;
}

export interface WorkflowConfig {
  repo: string;
}

export interface ScriptConfig {
  label: string;
  command: string;
}

export interface ProjectConfig {
  slug: string;
  label: string;
  description: string;
  icon: string;
  grafanaPanels?: GrafanaPanelConfig[];
  workflows?: WorkflowConfig[];
  scripts?: ScriptConfig[];
}

export interface CategoryConfig {
  slug: string;
  label: string;
  description: string;
  icon: string;
  projects: ProjectConfig[];
}

export interface KubeContextConfig {
  context: string;
  label: string;
}

export interface GrafanaDashboardConfig {
  grafanaBase: string;
  dashboardUid: string;
  orgId?: number;
  from?: string;
  to?: string;
  excludePanelIds?: number[];
}

export interface SanctumConfig {
  title: string;
  categories: CategoryConfig[];
  dashboardPanels: GrafanaPanelConfig[];
  grafanaDashboards: GrafanaDashboardConfig[];
  failedBuildsRepos: string[];
  kubeContexts: KubeContextConfig[];
}

const config: SanctumConfig = {
  title: "Sanctum",

  categories: [
    {
      slug: "cybersec",
      label: "Cyber Sec",
      description: "Security projects and tools",
      icon: "🛡️",
      projects: [
        {
          slug: "ssi",
          label: "SSI",
          description: "SSI project",
          icon: "🔐",
        },
        {
          slug: "nps",
          label: "NPS",
          description: "NPS project",
          icon: "📊",
        },
        {
          slug: "l2k",
          label: "L2K",
          description: "L2K project",
          icon: "🔑",
        },
        {
          slug: "scar",
          label: "SCAR",
          description: "SCAR project",
          icon: "🛡️",
        },
      ],
    },
  ],

  dashboardPanels: [],

  grafanaDashboards: [
    {
      grafanaBase: "https://grafana.tools.cosmic.sky",
      dashboardUid: "73rxzt-Hk",
      excludePanelIds: [19, 16, 18],
    },
  ],

  failedBuildsRepos: [
    "NBCUDTC/ovp-ssi",
    "NBCUDTC/ovp-l2k",
    "NBCUDTC/ovp-scar",
    "NBCUDTC/ovp-c3po",
    "NBCUDTC/spc-kraken",
  ],

  kubeContexts: [
    { context: "sky-dev-eucentral1", label: "Sky Dev (eu-central-1)" },
    { context: "sky-dev-euwest1", label: "Sky Dev (eu-west-1)" },
    { context: "nbcu-int-nft-useast2", label: "NBCU INT NFT (us-east-2)" },
    { context: "nbcu-int-nft-uswest2", label: "NBCU INT NFT (us-west-2)" },
    { context: "tools", label: "Tools (cosmic.sky)" },
    { context: "nbcu-dev-uswest2", label: "NBCU Dev (us-west-2)" },
    { context: "nbcu-dev-useast2", label: "NBCU Dev (us-east-2)" },
  ],
};

export default config;
