// The page numbers to show: first, last and those around the current page,
// with "…" for the gaps, e.g. 1 … 59 60 61 … 122.
const pagesToShow = (current, total) => {
    if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
    const from = Math.max(2, Math.min(current - 1, total - 4));
    const to = Math.min(total - 1, Math.max(current + 1, 5));
    const pages = [1];
    if (from > 2) pages.push("gap-start");
    for (let page = from; page <= to; page += 1) pages.push(page);
    if (to < total - 1) pages.push("gap-end");
    pages.push(total);
    return pages;
};

const Pagination = ({
    currentPage = 1,
    totalPages = 1,
    onPageChange,
    totalItems = 0,
    pageSize = 10,
}) => {

    const startItem =
        totalItems === 0 ? 0 : (currentPage - 1) * pageSize + 1;

    const endItem = Math.min(
        currentPage * pageSize,
        totalItems
    );

    const handlePageChange = (page) => {
        if (
            page >= 1 &&
            page <= totalPages &&
            page !== currentPage
        ) {
            onPageChange(page);
        }
    };

    return (
        <div className="flex flex-wrap items-center justify-between gap-3 mt-4 text-xs">

            {/* Pagination Buttons */}
            <div className="flex flex-wrap items-center gap-1">

                {/* Previous */}
                <button
                    type="button"
                    disabled={currentPage === 1}
                    onClick={() => handlePageChange(currentPage - 1)}
                    className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    Previous
                </button>

                {/* Page Numbers */}
                {pagesToShow(currentPage, totalPages).map((page) => typeof page === "string" ? (
                    <span key={page} aria-hidden="true" className="px-1 text-stone-400">…</span>
                ) : (
                    <button
                        key={page}
                        type="button"
                        aria-label={`Page ${page}`}
                        aria-current={currentPage === page ? "page" : undefined}
                        onClick={() => handlePageChange(page)}
                        className={`px-3 py-1.5 rounded-lg border transition-colors ${
                            currentPage === page
                                ? "bg-gold-600 text-white border-gold-600"
                                : "border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
                        }`}
                    >
                        {page}
                    </button>
                ))}

                {/* Next */}
                <button
                    type="button"
                    disabled={currentPage === totalPages}
                    onClick={() => handlePageChange(currentPage + 1)}
                    className="px-3 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                    Next
                </button>

            </div>

            {/* Showing */}
            <span className="text-stone-500 dark:text-stone-400">
                Showing {startItem}–{endItem} of {totalItems}
            </span>

        </div>
    );
};

export default Pagination;