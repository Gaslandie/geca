<?php

namespace App\Console\Commands;

use App\Services\PublicPublication;
use Illuminate\Console\Command;

class RecoverPublication extends Command
{
    protected $signature = 'geca:recover-publication';

    protected $description = 'Relancer uniquement une demande approuvée restée en attente';

    public function handle(PublicPublication $publication): int
    {
        try {
            $result = $publication->signalGithub();
            if (! in_array($result, ['inspect', 'cancelled'], true)) {
                return self::SUCCESS;
            }
        } catch (\Throwable) {
            // Aucune donnée privée dans la sortie du cron.
        }
        $this->error('GECA : vérifier la demande, GitHub et la version HTTPS avant toute reprise.');

        return self::FAILURE;
    }
}
