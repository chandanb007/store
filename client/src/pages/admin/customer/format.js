export const formatMoney = (value) =>
    `₹${Number(value || 0).toLocaleString("en-IN",{ maximumFractionDigits: 2 })}`;

export const formatDate = (date) =>
    date
        ? new Date(date).toLocaleDateString("en-IN",{ day: "2-digit",month: "short",year: "numeric" })
        : "-";

export const formatDateTime = (date) =>
    date
        ? new Date(date).toLocaleString("en-IN",{
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            hour12: true,
        })
        : "-";

export const initials = (name = "") =>
    name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0,2)
        .map((word) => word[0].toUpperCase())
        .join("") || "?";
