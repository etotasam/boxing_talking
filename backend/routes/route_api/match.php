<?php

use Illuminate\Support\Facades\Route;
use App\Http\Controllers\Api\MatchController;
use App\Http\Controllers\Api\ScorecardController;
use App\Http\Middleware\VerifyScorecardUser;



Route::get('/match', [MatchController::class, 'index']);
Route::get('/match/{match}/show', [MatchController::class, 'show'])
  ->where('match', '[1-9][0-9]*')
  ->middleware('cache.headers:no_store');

Route::middleware(['auth.user', VerifyScorecardUser::class])
  ->where(['match' => '[1-9][0-9]*'])
  ->group(function () {
    Route::get('/match/{match}/scorecard', [ScorecardController::class, 'show']);
    Route::put('/match/{match}/scorecard', [ScorecardController::class, 'update']);
  });

// !管理者
Route::middleware('administrator')->group(function () {
  Route::post('/match', [MatchController::class, 'store']);
  Route::delete('/match', [MatchController::class, 'destroy']);
  Route::patch('/match', [MatchController::class, 'update']);
  Route::post('/match/result', [MatchController::class, 'resultStore']);
});
