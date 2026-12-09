<?php

namespace App\Http\Controllers\Admin;

use Inertia\Inertia;
use App\Models\Redirection;
use Illuminate\Http\Request;
use App\Http\Controllers\Controller;

class RedirectionController extends Controller
{
    public function __construct()
    {
        $this->middleware('permission:view-redirection')->only(['index', 'show']);
        $this->middleware('permission:create-redirection')->only(['create', 'store']);
        $this->middleware('permission:edit-redirection')->only(['edit', 'update']);
        $this->middleware('permission:delete-redirection')->only(['destroy']);
    }

    public function index(Request $request)
    {
        $search = $request->input('search');


        return Inertia::render('Redirection/Index', [
            'searchTerm' => $search ?? '',
            // 'seo' => $seo,
        ]);
    }

    public function create()
    {
        $previousUrl = url()->previous();
        if ($previousUrl && str_contains($previousUrl, '/redirection')) {
            if (
                !str_contains($previousUrl, '/create') &&
                !str_contains($previousUrl, '/edit')
            ) {
                session(['return_url.redirection' => $previousUrl]);
            }
        }

        return Inertia::render('Redirection/Create');
    }
}
