<?php

namespace App\Http\Controllers;

use App\Services\PublicPublication;
use Illuminate\Http\Request;

class PublicationController extends Controller
{
    public function index(Request $request, PublicPublication $publication)
    {
        abort_unless($request->user()->managesAccounts(), 403);
        $candidate = $publication->candidate();

        return view('publication.index', ['state' => $publication->locked(fn () => $publication->state()), 'candidate' => $candidate, 'fingerprint' => $publication->fingerprint($candidate), 'enabled' => $publication->enabled()]);
    }

    public function store(Request $request, PublicPublication $publication)
    {
        abort_unless($request->user()->managesAccounts(), 403);
        $id = $publication->request($request);
        try {
            $publication->signalGithub($id);
        } catch (\Throwable) {
            // La copie approuvée reste disponible pour la commande de rattrapage.
            return redirect()->route('publication.index')->with('status', 'Demande enregistrée. Envoi à GitHub à vérifier. Ne la renvoyez pas.');
        }

        return redirect()->route('publication.index')->with('status', 'Publication demandée. Cette page indiquera quand la version sera en ligne.');
    }
}
