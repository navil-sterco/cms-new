/** Keys sent by App\Http\Controllers\Admin\DashboardController. */
export interface DashboardStats {
    total_pages?: number;
    published_pages?: number;
    draft_pages?: number;
    archived_pages?: number;
    tottal_pages_published_percent?: number;
    total_pages_section?: number;
    active_sections?: number;
    tottal_pages_section_active_percent?: number;
    total_images?: number;
    total_modules?: number;
    total_users?: number;
    total_enquiries?: number;
    /** Not currently sent by the backend; the Menus card falls back to 0. */
    total_menus?: number;
}
