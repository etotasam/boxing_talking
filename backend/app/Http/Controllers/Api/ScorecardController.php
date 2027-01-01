<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\ScorecardConflictException;
use App\Http\Resources\ScorecardResource;
use App\Models\BoxingMatch;
use App\Services\ScorecardSubmissionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

final class ScorecardController extends ApiController
{
    /** 提出済みの本人の採点を返す。未提出でも取得は成功とする。 */
    public function show(Request $request, BoxingMatch $match): JsonResponse
    {
        // 再提出の途中で親と明細が別の更新番号にならないようにする。
        $card = DB::transaction(fn () => $request->user('web')->scorecards()
            ->where('match_id', $match->id)
            ->sharedLock()
            ->with('rounds')
            ->first());

        return response()->json(['data' => $card === null ? null : new ScorecardResource($card)]);
    }

    /** 本人の初回提出・再提出を処理し、GETと同じ形式で確定版を返す。 */
    public function update(
        Request $request,
        BoxingMatch $match,
        ScorecardSubmissionService $service,
    ): JsonResponse {
        try {
            $data = $this->submissionData($request);
            $card = $service->submit(
                $request->user('web'),
                $match->id,
                $data['version'],
                $data['scoringRuleVersion'],
                $data['scheduledRounds'],
                $data['rounds'],
                $data['finish'],
            );
        } catch (ScorecardConflictException) {
            return $this->setHttpStatusCode(409)->responseWithError('試合情報と採点結果を再取得してください。', null);
        } catch (InvalidArgumentException $error) {
            return $this->setHttpStatusCode(422)->responseWithError($error->getMessage(), null);
        }

        return response()->json(['data' => new ScorecardResource($card)]);
    }

    /** 空文字のnull変換や配列とオブジェクトの混同を避けるため、元のJSONで提出形式を検証する。 */
    private function submissionData(Request $request): array
    {
        $body = $request->getContent();
        $data = json_decode($body);
        $keys = ['version', 'scoringRuleVersion', 'scheduledRounds', 'rounds', 'finish'];
        if (!$request->isJson() || $request->query() || !is_object($data)
            || count((array) $data) !== count($keys) || array_diff($keys, array_keys((array) $data))) {
            throw new InvalidArgumentException('scorecard');
        }

        if ($data->version !== null && (!is_int($data->version) || $data->version < 1)) {
            throw new InvalidArgumentException('version');
        }
        foreach (['scoringRuleVersion', 'scheduledRounds'] as $field) {
            if (!is_int($data->$field) || $data->$field < 1) {
                throw new InvalidArgumentException($field);
            }
        }
        if (!is_array($data->rounds)) {
            throw new InvalidArgumentException('rounds');
        }
        if ($data->finish !== null && !is_object($data->finish)) {
            throw new InvalidArgumentException('finish');
        }

        return json_decode($body, true);
    }
}
