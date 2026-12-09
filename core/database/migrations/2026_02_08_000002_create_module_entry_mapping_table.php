<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('module_entry_mapping', function (Blueprint $table) {
            $table->id();
            $table->foreignId('module_entry_id')->constrained('module_entries')->cascadeOnDelete();
            $table->foreignId('related_module_entry_id')->constrained('module_entries')->cascadeOnDelete();
            $table->timestamps();

            $table->unique(['module_entry_id', 'related_module_entry_id'], 'mod_entry_mapping_unique');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('module_entry_mapping');
    }
};
