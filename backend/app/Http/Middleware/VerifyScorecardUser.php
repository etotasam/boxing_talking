<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;

final class VerifyScorecardUser extends MyJsonResponse
{
    /** 別タブでログイン先が変わった場合は、取得・更新ともに拒否する。 */
    public function handle(Request $request, Closure $next)
    {
        $user = $request->user('web');
        if (!$user) {
            return $this->responseUnauthorized('ログインしてください。');
        }
        if ($request->header('X-Expected-User-Id') !== (string) $user->getKey()) {
            return $this->responseAccessDenied('ログイン中のユーザーを再確認してください。');
        }

        return $next($request);
    }
}
