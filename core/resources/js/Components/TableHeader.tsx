import type { ReactNode } from 'react';
import { Link } from '@inertiajs/react';
import SearchBar from './SearchBar';

interface TableHeaderProps {
    searchValue?: string;
    onSearchChange?: (value: string) => void;
    searchPlaceholder?: string;
    addButtonText?: string;
    addButtonRoute?: string;
    addButtonIcon?: string;
    showAddButton?: boolean;
    additionalButtons?: ReactNode;
    filters?: ReactNode;
    searchColClass?: string;
    filterColClass?: string;
    buttonColClass?: string;
}

const TableHeader = ({
    searchValue,
    onSearchChange,
    searchPlaceholder = "Search...",
    addButtonText,
    addButtonRoute,
    addButtonIcon = "bx-plus",
    showAddButton = true,
    additionalButtons = null,
    filters = null,
    searchColClass,
    filterColClass,
    buttonColClass,
}: TableHeaderProps) => {
    return (
        <div className="card-header">
            <div className="row g-2 align-items-center">

                {/* Search */}
                <div className={searchColClass}>
                    <SearchBar
                        value={searchValue}
                        onChange={onSearchChange}
                        placeholder={searchPlaceholder}
                    />
                </div>

                {/* Filters */}
                {filters && (
                    <div className={filterColClass}>
                        {filters}
                    </div>
                )}

                {/* Buttons */}
                <div className={buttonColClass}>
                    <div className="d-flex justify-content-end gap-2">
                        {additionalButtons}
                        {showAddButton && addButtonRoute && (
                            <Link href={addButtonRoute} className="btn btn-primary">
                                <i className={`bx ${addButtonIcon} me-1`}></i>
                                <span className="d-none d-sm-inline-block">
                                    {addButtonText}
                                </span>
                            </Link>
                        )}
                    </div>
                </div>

            </div>
        </div>
    );
};

export default TableHeader;