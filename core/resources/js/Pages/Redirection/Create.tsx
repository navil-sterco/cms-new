import { useForm } from '@inertiajs/react';
import React from 'react'
import RedirectionForm from './partials/RedirectionForm';
import FormLayout from '../../Components/FormLayout';
import FormActions from '@/Components/FormActions';

const RedirectionCreate = () => {
    const { data, setData, post, progress, errors, processing } = useForm({
        old_url: "",
        new_url: "",
    });

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        post(route("redirection.store"));
    };

    const handleDataChange = (field: "old_url" | "new_url", value: string) => {
        setData(field, value);
    };

    return (
        <>
            <FormLayout
                title="Create Redirection"
                subtitle="Add a new redirection to the website"
                onSubmit={handleSubmit}
                processing={processing}
            >
                <RedirectionForm
                    data={data}
                    errors={errors}
                    processing={processing}
                    onDataChange={handleDataChange}
                    progress={progress}
                >
                    <FormActions
                        processing={processing}
                        submitText="Create Redirection"
                        cancelText="Cancel"
                        submitButtonProps={{
                            variant: 'primary',
                        }}
                    />
                </RedirectionForm>
            </FormLayout>
        </>
    );
}

export default RedirectionCreate;
