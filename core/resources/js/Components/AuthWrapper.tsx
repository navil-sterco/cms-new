import type { ReactNode } from "react";
import "../../css/page-auth.css";
import { Link, usePage } from "@inertiajs/react";
export const AuthWrapper = ({ children }: { children: ReactNode }) => {
    const { appLogo } = usePage().props;
    return (
        <div className="container-xxl">
            <div className="authentication-wrapper authentication-basic container-p-y">
                <div className="authentication-inner">
                    <div className="card">
                        <div className="card-body">
                            <div className="app-brand justify-content-center">
                                <Link
                                    aria-label="Go to Home Page"
                                    href="/"
                                    className="app-brand-link gap-2"
                                >
                                    <span
                                        className="app-brand-logo demo"
                                        style={{
                                            border: "1px solid #ccc",
                                            padding: "10px 20px",
                                            borderRadius: "8px",
                                        }}
                                    >
                                        <img
                                            src={appLogo}
                                            alt="sneat-logo"
                                            style={{
                                                width: "auto",
                                                height: "40px",
                                                borderRadius: "8px",
                                            }}
                                        />
                                    </span>
                                </Link>
                            </div>
                            {children}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};
