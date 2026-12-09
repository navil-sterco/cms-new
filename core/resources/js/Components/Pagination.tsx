import { Link, usePage } from "@inertiajs/react";
import type { PaginationLink } from "@/types/shared";

export default function Pagination({ links = [] }: { links?: PaginationLink[]; query?: string }) {
    const { searchTerm } = usePage().props;

    if (links.length === 3) return null;

    return (
        <ul className="pagination">
            {links.map(({ active, label, url }) =>
                url === null ? (
                    <li key={label} className="page-item disabled">
                        <span className="page-link text-black" dangerouslySetInnerHTML={{ __html: label }}></span>
                    </li>
                ) : (
                    <li key={label} className={`page-item ${active ? "active" : ""}`}>
                        <Link
                            className="page-link"
                            href={`${url}&search=${encodeURIComponent(searchTerm || "")}`}
                            preserveState={true}
                            replace={true}
                        >
                            <span dangerouslySetInnerHTML={{ __html: label }}></span>
                        </Link>
                    </li>
                ),
            )}
        </ul>
    );
}
