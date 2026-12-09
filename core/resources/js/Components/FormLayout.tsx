import type { FormEventHandler, ReactNode } from 'react';

interface FormLayoutProps {
    title: ReactNode;
    subtitle?: ReactNode;
    children: ReactNode;
    cardClassName?: string;
    headerClassName?: string;
    bodyClassName?: string;
    footer?: ReactNode;
    onSubmit?: FormEventHandler<HTMLFormElement>;
    processing?: boolean;
}

const FormLayout = ({
    title,
    subtitle,
    children,
    cardClassName = '',
    headerClassName = '',
    bodyClassName = '',
    footer,
    onSubmit,
}: FormLayoutProps) => {
    return (
        <>
            <div className={`mb-4 ${headerClassName}`}>
                <h1 className="text-muted mb-1">{title}</h1>
                {subtitle && (
                    <p className="text-muted text-sm">{subtitle}</p>
                )}
            </div>
            
            <div className={`card mb-4 ${cardClassName}`}>
                <form onSubmit={onSubmit}>
                    <div className={`card-body ${bodyClassName}`}>
                        {children}
                    </div>
                    
                    {footer && (
                        <div className="card-footer">
                            {footer}
                        </div>
                    )}
                </form>
            </div>
        </>
    );
};

export default FormLayout;