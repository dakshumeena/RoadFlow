export const endpoints = {
    login: "/auth/login",
    users: "/users",
    packages: "/packages",
    layers: "/layers",
    rfis: "/rfis",
    plans: "/monthly-plans",
    audit: "/audit-logs",

    // Dashboard
    dashboard: "/dashboard/overview",
    progress: "/dashboard/progress",

    packageProgress: (id) =>
        `/dashboard/progress/${id}`,

    monthlyProgress: (id) =>
        `/dashboard/monthly-progress/${id}`,

    chainage: (id) =>
        `/dashboard/chainage-strip/${id}`,

    stuck: "/dashboard/stuck-stretches",
    delay: "/dashboard/schedule-delay",

    // Package members
    members: (id) => `/packages/${id}/members`,

    removeMember: (id, userId) =>
        `/packages/${id}/members/${userId}`,

    // RFI workflow
    submit: (id) => `/rfis/${id}/submit`,
    schedule: (id) => `/rfis/${id}/schedule`,
    inspect: (id) => `/rfis/${id}/inspect`,
    approve: (id) => `/rfis/${id}/approve`,
    resubmit: (id) => `/rfis/${id}/revisions`,
    approvals: (id) => `/rfis/${id}/approvals`,
    revisions: (id) => `/rfis/${id}/revisions`,

    // CSV upload
    upload: "/monthly-plans/upload",
    historicalProgress: (packageId, date) =>
    `/dashboard/progress/historical?packageId=${packageId}&date=${date}`,

    weeklyProgressPDF: "/dashboard/weekly-progress/pdf",
};