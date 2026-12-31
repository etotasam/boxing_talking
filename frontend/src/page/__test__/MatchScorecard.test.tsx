import '@testing-library/jest-dom/vitest';
import { focusManager, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { HelmetProvider } from 'react-helmet-async';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Axios } from '@/api/axios';
import { API_PATH } from '@/constants/apiPath';
import { MatchScorecardLink } from '@/components/module/MatchComponent/component/MatchInfo/components/MatchScorecardLink';
import { FinishScorecardDialog } from '@/components/module/Scorecard/FinishScorecardDialog';
import { ROUTE_PATH } from '@/constants/routePath';
import { QUERY_KEY } from '@/constants/queryKeys';
import { match } from '@/hooks/apiHooks/match/__test__/testUtils';
import { createQueryClient } from '@/queryClient';
import type { RoundScore } from '@/components/module/Scorecard/roundScore';
import type { ScorecardSettings } from '@/types/match';
import { MatchScorecard } from '../MatchScorecard';

const scorecard = {
  scheduledRounds: 8,
  opensAt: '2026-12-10T00:00:00+09:00',
  closesAt: '2026-12-18T00:00:00+09:00',
  serverNow: '2026-12-10T12:00:00+09:00',
};
const detailUrl = `${ROUTE_PATH.PAST_MATCH_SINGLE}?match_id=${match.id}`;
const scorecardUrl = `/match/${match.id}/scorecard`;

const mockScorecard = (
  data: { data: typeof match; scorecard: ScorecardSettings } = { data: match, scorecard }
) => {
  const loadMatch = vi.fn().mockResolvedValue({ data });
  const get = vi.spyOn(Axios, 'get').mockImplementation(async (url) => {
    if (url === API_PATH.USER) return { data: { data: null } };
    if (url === API_PATH.GUEST) return { data: true };
    return loadMatch();
  });
  return { get, loadMatch };
};

const createGuestClient = () => {
  const client = createQueryClient();
  client.setQueryData([QUERY_KEY.AUTH], null);
  client.setQueryData([QUERY_KEY.GUEST], true);
  return client;
};

const renderRoutes = (path: string, client = createGuestClient()) =>
  render(
    <QueryClientProvider client={client}>
      <HelmetProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path={ROUTE_PATH.MATCH_SCORECARD} element={<MatchScorecard />} />
            <Route
              path={ROUTE_PATH.PAST_MATCH_SINGLE}
              element={<MatchScorecardLink matchId={match.id} />}
            />
          </Routes>
        </MemoryRouter>
      </HelmetProvider>
    </QueryClientProvider>
  );

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  focusManager.setFocused(undefined);
  vi.restoreAllMocks();
});

const scoreRed = async () => {
  fireEvent.click(await screen.findByRole('button', { name: '1Rを採点' }));
  fireEvent.click(screen.getByRole('button', { name: /赤コーナー.*を勝者に選ぶ/ }));
  fireEvent.click(screen.getByRole('button', { name: '採点を反映' }));
  expect(await screen.findByText('赤の合計点 10')).toBeInTheDocument();
};

const seedRounds = (rounds: number[]) => {
  const counts = { knockdowns: 0, deductions: 0 };
  localStorage.setItem(
    `boxing-talking:scorecard:v1:guest:${match.id}`,
    JSON.stringify({
      rounds: Object.fromEntries(
        rounds.map((round) => [round, { winner: 'red', red: counts, blue: counts }])
      ),
    })
  );
};

const openFinish = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'ここまでで終了' }));
  return within(screen.getByRole('dialog'));
};

const chooseRedKO = (dialog: ReturnType<typeof within>) => {
  fireEvent.click(dialog.getByRole('button', { name: 'KO', exact: true }));
  expect(dialog.getByRole('button', { name: '保存' })).toBeDisabled();
  fireEvent.click(dialog.getByRole('button', { name: /赤コーナー.*を勝者に選ぶ/ }));
};

describe('試合の採点ページ', () => {
  test('試合詳細から採点表を開き、元の試合詳細へ戻れる', async () => {
    mockScorecard();
    renderRoutes(`${ROUTE_PATH.PAST_MATCH_SINGLE}/?match_id=${match.id}`);

    fireEvent.click(await screen.findByRole('link', { name: '試合を採点する' }));

    expect(await screen.findByRole('heading', { name: match.redBoxer.name })).toBeVisible();
    expect(await screen.findByRole('button', { name: '8Rを採点' })).toBeVisible();
    const table = screen.getByRole('table', { name: 'ラウンド採点表' });
    expect(within(table).getAllByRole('rowheader')).toHaveLength(8);

    const back = screen.getByRole('link', { name: '試合詳細に戻る' });
    expect(back).toHaveAttribute('href', detailUrl);
    fireEvent.click(back);
    expect(await screen.findByRole('link', { name: '試合を採点する' })).toBeVisible();
  });

  test.each([
    ['受付前', '2026-12-09T23:50:00+09:00', '10日'],
    ['受付終了', '2026-12-18T00:00:00+09:00', '採点を見る'],
  ])('%sの試合詳細に受付状態を表示する', async (_, serverNow, expected) => {
    mockScorecard({ data: match, scorecard: { ...scorecard, serverNow } });
    renderRoutes(detailUrl);

    expect(await screen.findByText(new RegExp(expected))).toBeVisible();
    expect(screen.queryByRole('link', { name: '試合を採点する' })).not.toBeInTheDocument();
  });

  test('直リンクでは試合一覧に戻れ、予定ラウンド数がない場合を案内する', async () => {
    mockScorecard({ data: match, scorecard: { ...scorecard, scheduledRounds: null } });
    renderRoutes(scorecardUrl);

    expect(screen.getByRole('link', { name: '試合一覧へ' })).toHaveAttribute('href', '/');
    expect(await screen.findByText('予定ラウンド数を取得できませんでした。')).toBeVisible();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  test('無効な試合IDでは通信せず、試合が見つからない旨を表示する', () => {
    const { loadMatch } = mockScorecard();
    renderRoutes('/match/1e2/scorecard');

    expect(screen.getByText('試合が見つかりませんでした。')).toBeVisible();
    expect(loadMatch).not.toHaveBeenCalled();
  });

  test('404では試合が見つからない旨を表示する', async () => {
    mockScorecard().loadMatch.mockRejectedValue({ status: 404 });
    renderRoutes(scorecardUrl);

    expect(await screen.findByText('試合が見つかりませんでした。')).toBeVisible();
    expect(screen.queryByRole('button', { name: '再試行' })).not.toBeInTheDocument();
  });

  test('通信失敗を案内し、再試行で採点表を表示する', async () => {
    mockScorecard()
      .loadMatch.mockRejectedValueOnce({ status: 503 })
      .mockResolvedValueOnce({ data: { data: match, scorecard } });
    renderRoutes(scorecardUrl);

    expect(await screen.findByText('試合情報を取得できませんでした。')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '再試行' }));
    expect(await screen.findByRole('table', { name: 'ラウンド採点表' })).toBeVisible();
  });

  test('要求した試合と異なるレスポンスを採点表に表示しない', async () => {
    mockScorecard({ data: { ...match, id: match.id + 1 }, scorecard });
    renderRoutes(scorecardUrl);

    expect(await screen.findByText('試合情報を取得できませんでした。')).toBeVisible();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  test('勝者・ダウン・反則減点から点数を計算し、採点表と合計に反映する', async () => {
    mockScorecard();
    renderRoutes(scorecardUrl);

    const rowButton = await screen.findByRole('button', { name: '1Rを採点' });
    fireEvent.click(rowButton);
    const dialog = within(screen.getByRole('dialog', { name: '1Rの採点' }));
    const apply = dialog.getByRole('button', { name: '採点を反映' });
    const basic = dialog.getByRole('group', { name: '基本点' });
    const final = dialog.getByRole('group', { name: '最終点' });

    expect(basic).toHaveTextContent('赤 0');
    expect(basic).toHaveTextContent('青 0');
    expect(apply).toBeDisabled();
    fireEvent.click(dialog.getByRole('button', { name: /赤コーナー.*を勝者に選ぶ/ }));
    const blueDown = dialog.getByRole('button', { name: /青コーナー.*のダウンを増やす/ });
    fireEvent.click(blueDown);
    expect(basic).toHaveTextContent('赤 10');
    expect(basic).toHaveTextContent('青 8');
    fireEvent.click(dialog.getByRole('button', { name: /赤コーナー.*のダウンを増やす/ }));
    fireEvent.click(dialog.getByRole('button', { name: /赤コーナー.*の減点を増やす/ }));
    expect(final).toHaveTextContent('赤 9');
    expect(final).toHaveTextContent('青 9');

    fireEvent.click(dialog.getByRole('button', { name: /青コーナー.*を勝者に選ぶ/ }));
    expect(final).toHaveTextContent('赤 8');
    expect(final).toHaveTextContent('青 10');
    fireEvent.click(apply);
    expect(await screen.findByText('赤の合計点 8')).toBeInTheDocument();
    expect(screen.getByText('青の合計点 10')).toBeInTheDocument();
    expect(rowButton).toHaveFocus();
    const [redCell, blueCell] = within(rowButton.closest('tr')!).getAllByRole('cell');
    expect(within(redCell).getByText('8')).toBeVisible();
    expect(within(redCell).getByText('ダウン1')).toBeVisible();
    expect(within(redCell).getByText('減点1')).toBeVisible();
    expect(within(blueCell).getByText('10')).toBeVisible();
    expect(within(blueCell).getByText('ダウン1')).toBeVisible();
    expect(within(blueCell).queryByText(/減点/)).not.toBeInTheDocument();
  });

  test('基本点を手動変更し、減点・合計・再読み込みに反映して自動に戻せる', async () => {
    mockScorecard();
    const page = renderRoutes(scorecardUrl);
    fireEvent.click(await screen.findByRole('button', { name: '1Rを採点' }));
    const dialog = within(screen.getByRole('dialog'));
    const change = dialog.getByRole('button', { name: '変更' });
    const mode = dialog.getByRole('status', { name: '基本点の計算方法' });
    expect(change).toBeDisabled();
    expect(mode).toBeEmptyDOMElement();
    fireEvent.click(dialog.getByRole('button', { name: /青コーナー.*を勝者に選ぶ/ }));
    expect(mode).toHaveTextContent('自動計算');
    fireEvent.click(change);
    expect(dialog.getByRole('button', { name: '赤9点、青10点（自動計算）' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(
      within(dialog.getByRole('group', { name: '基本点の候補' })).getAllByRole('button')
    ).toHaveLength(2);
    fireEvent.click(dialog.getByRole('button', { name: '赤8点、青10点' }));
    expect(change).toHaveFocus();
    expect(mode).toHaveTextContent('手動変更');
    fireEvent.click(dialog.getByRole('button', { name: /赤コーナー.*の減点を増やす/ }));
    expect(dialog.getByRole('group', { name: '基本点' })).toHaveTextContent('赤 8');
    expect(dialog.getByRole('group', { name: '最終点' })).toHaveTextContent('赤 7');
    fireEvent.click(dialog.getByRole('button', { name: '採点を反映' }));
    expect(await screen.findByText('赤の合計点 7')).toBeInTheDocument();
    page.unmount();

    renderRoutes(scorecardUrl);
    expect(await screen.findByText('赤の合計点 7')).toBeInTheDocument();
    const table = within(screen.getByRole('table', { name: 'ラウンド採点表' }));
    expect(table.getByText('減点1')).toBeVisible();
    expect(table.queryByText(/ダウン|減点0|手動変更|自動計算/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '1Rを採点' }));
    expect(screen.getByText('手動変更')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '自動に戻す' }));
    expect(screen.getByRole('status', { name: '基本点の計算方法' })).toHaveTextContent('自動計算');
    expect(screen.getByRole('group', { name: '基本点' })).toHaveTextContent('赤 9');
    expect(screen.getByRole('group', { name: '最終点' })).toHaveTextContent('赤 8');
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(screen.getByText('赤の合計点 7')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '1Rを採点' }));
    fireEvent.click(screen.getByRole('button', { name: '採点を取り消す' }));
    expect(await screen.findByText('赤の合計点なし')).toBeInTheDocument();
    expect(table.queryByText(/減点/)).not.toBeInTheDocument();
  });

  test('ダウンと勝者の変更に合わせて基本点と選択可否を更新する', async () => {
    mockScorecard();
    renderRoutes(scorecardUrl);
    fireEvent.click(await screen.findByRole('button', { name: '1Rを採点' }));
    const dialog = within(screen.getByRole('dialog'));
    const red = dialog.getByRole('button', { name: /赤コーナー.*を勝者に選ぶ/ });
    const blue = dialog.getByRole('button', { name: /青コーナー.*を勝者に選ぶ/ });
    const blueDown = dialog.getByRole('button', { name: /青コーナー.*のダウンを増やす/ });
    const change = dialog.getByRole('button', { name: '変更' });
    const basic = dialog.getByRole('group', { name: '基本点' });
    fireEvent.click(red);
    fireEvent.click(change);
    fireEvent.click(dialog.getByRole('button', { name: '赤10点、青8点' }));
    fireEvent.click(red);
    expect(dialog.getByText('手動変更')).toBeVisible();
    fireEvent.click(blue);
    expect(basic).toHaveTextContent('赤 9');
    expect(dialog.queryByText('手動変更')).not.toBeInTheDocument();
    fireEvent.click(blueDown);
    expect(blue).toBeDisabled();
    expect(red).toHaveAttribute('aria-pressed', 'false');
    expect(basic).toHaveTextContent('青 0');
    expect(dialog.getByRole('button', { name: '採点を反映' })).toBeDisabled();
    fireEvent.click(dialog.getByRole('button', { name: /青コーナー.*のダウンを減らす/ }));
    expect(blue).toBeEnabled();
    expect(blue).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(red);
    fireEvent.click(blueDown);
    fireEvent.click(change);
    fireEvent.click(dialog.getByRole('button', { name: '赤10点、青9点' }));
    fireEvent.click(blueDown);
    expect(basic).toHaveTextContent('青 7');
    expect(dialog.getByRole('status', { name: '基本点の計算方法' })).toHaveTextContent('自動計算');
    expect(dialog.queryByText('手動変更')).not.toBeInTheDocument();
  });

  test('ダウンが多い勝者を含む旧下書きは閲覧でき、修正時には再選択を求める', async () => {
    mockScorecard();
    const key = `boxing-talking:scorecard:v1:guest:${match.id}`;
    const old = JSON.stringify({
      rounds: {
        1: {
          winner: 'red',
          red: { knockdowns: 1, deductions: 0 },
          blue: { knockdowns: 0, deductions: 0 },
        },
      },
    });
    localStorage.setItem(key, old);
    renderRoutes(scorecardUrl);
    expect(await screen.findByText('赤の合計点 10')).toBeInTheDocument();
    const opener = screen.getByRole('button', { name: '1Rを採点' });
    fireEvent.click(opener);
    expect(screen.getByText('ダウンが少ない選手を選んでください。')).toBeVisible();
    expect(screen.getByRole('button', { name: '採点を反映' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    expect(localStorage.getItem(key)).toBe(old);
    fireEvent.click(opener);
    fireEvent.click(screen.getByRole('button', { name: /青コーナー.*を勝者に選ぶ/ }));
    fireEvent.click(screen.getByRole('button', { name: '採点を反映' }));
    expect(await screen.findByText('赤の合計点 8')).toBeInTheDocument();
  });

  describe('12ラウンドの合計点', () => {
    const counts = { knockdowns: 0, deductions: 0 };
    const red: RoundScore = { winner: 'red', red: counts, blue: counts };
    const blue: RoundScore = { ...red, winner: 'blue' };

    const openScorecard = (rounds: RoundScore[]) => {
      mockScorecard({ data: match, scorecard: { ...scorecard, scheduledRounds: 12 } });
      localStorage.setItem(
        `boxing-talking:scorecard:v1:guest:${match.id}`,
        JSON.stringify({ rounds: Object.fromEntries(rounds.map((score, i) => [i + 1, score])) })
      );
      return renderRoutes(scorecardUrl);
    };

    const alternating = Array.from({ length: 12 }, (_, i) => (i % 2 === 0 ? red : blue));
    const expectTotals = async (operation: string, red: number, blue: number, complete = true) => {
      await waitFor(() => {
        const actual = [
          screen.queryByText(/^赤の合計点/)?.textContent ?? '赤の合計点なし',
          screen.queryByText(/^青の合計点/)?.textContent ?? '青の合計点なし',
          screen.queryByText('採点完了') ? '完了' : '未完了',
        ];
        const expected = [`赤の合計点 ${red}`, `青の合計点 ${blue}`, complete ? '完了' : '未完了'];
        expect(
          actual,
          `12R戦・${operation}\n期待値：${expected.join('、')}\n実際の値：${actual.join('、')}`
        ).toEqual(expected);
      });
    };

    test('赤青交互の114対114から3Rだけを10対8に修正し、再読み込み後も維持する', async () => {
      const page = openScorecard(alternating);
      await expectTotals('全ラウンド採点済み', 114, 114);
      fireEvent.click(screen.getByRole('button', { name: '3Rを採点' }));
      fireEvent.click(screen.getByRole('button', { name: '変更' }));
      fireEvent.click(screen.getByRole('button', { name: '赤10点、青8点' }));
      fireEvent.click(screen.getByRole('button', { name: '採点を反映' }));
      await expectTotals('3Rを10対8に修正', 114, 113);
      page.unmount();
      renderRoutes(scorecardUrl);
      await expectTotals('3R修正後の再読み込み', 114, 113);
    });

    test('4Rを取り消すと完了が解除され、再採点で合計点と完了が戻る', async () => {
      openScorecard(
        alternating.map((score, i) => (i === 2 ? { ...score, manualLoserScore: 8 } : score))
      );
      await expectTotals('3Rのみ10対8で採点済み', 114, 113);
      fireEvent.click(screen.getByRole('button', { name: '4Rを採点' }));
      fireEvent.click(screen.getByRole('button', { name: '採点を取り消す' }));
      await expectTotals('4Rの9対10を取り消し', 105, 103, false);
      fireEvent.click(screen.getByRole('button', { name: '4Rを採点' }));
      fireEvent.click(screen.getByRole('button', { name: /青コーナー.*を勝者に選ぶ/ }));
      fireEvent.click(screen.getByRole('button', { name: '採点を反映' }));
      await expectTotals('4Rを9対10で再採点', 114, 113);
    });

    test('ダウン・手動変更・反則減点が混在する試合では最終点を合計する', async () => {
      openScorecard([
        ...alternating.slice(0, 8), // 76対76
        {
          ...red,
          red: { ...counts, deductions: 1 },
          blue: { ...counts, knockdowns: 1 },
          manualLoserScore: 9,
        }, // 9対9
        { ...blue, red: { ...counts, knockdowns: 2 }, blue: { ...counts, deductions: 1 } }, // 7対9
        { ...red, red: { knockdowns: 3, deductions: 3 }, blue: { knockdowns: 3, deductions: 3 } }, // 7対6
        { ...blue, red: { ...counts, deductions: 1 }, manualLoserScore: 8 }, // 7対10
      ]);
      await expectTotals('9〜12Rの最終点（9対9、7対9、7対6、7対10）を加算', 106, 110);
    });
  });

  describe('不正な下書きの保護', () => {
    const counts = { knockdowns: 0, deductions: 0 };
    const valid = { winner: 'red', red: counts, blue: counts };
    const saved = (score: unknown) => JSON.stringify({ rounds: { 1: valid, 2: score } });

    const expectRejected = async (raw: string, condition: string) => {
      const key = `boxing-talking:scorecard:v1:guest:${match.id}`;
      localStorage.setItem(key, raw);
      const page = renderRoutes(scorecardUrl);
      const context = `下書きの読み込み：${condition}`;
      await waitFor(() => {
        const actual = screen.queryByRole('alert')?.textContent;
        expect(
          actual,
          `${context}\n期待値：読み込みエラー\n実際の表示：${actual ?? '警告なし'}`
        ).toBe('ブラウザに保存された採点を読み込めませんでした。');
      });
      expect(
        screen.queryByRole('button', { name: '1Rを採点' }),
        `${context}で採点操作が可能になっています`
      ).not.toBeInTheDocument();
      expect(
        screen.queryByText('赤の合計点 10'),
        `${context}で一部だけが集計されています`
      ).not.toBeInTheDocument();
      expect(localStorage.getItem(key), `${context}で元の下書きが変更されています`).toBe(raw);
      page.unmount();
    };

    test('赤青それぞれのダウンと反則減点は0〜3の整数だけを受け付ける', async () => {
      mockScorecard();
      for (const side of ['red', 'blue'] as const) {
        for (const field of ['knockdowns', 'deductions'] as const) {
          for (const value of [-1, 4, 1.5, '1', null]) {
            const label = `${side === 'red' ? '赤' : '青'}の${
              field === 'knockdowns' ? 'ダウン' : '反則減点'
            }`;
            await expectRejected(
              saved({ ...valid, [side]: { ...counts, [field]: value } }),
              `2Rの${label}が${JSON.stringify(value)}`
            );
          }
        }
      }
    });

    test('候補外・小数・文字列・nullの手動点から採点を復元しない', async () => {
      mockScorecard();
      for (const manualLoserScore of [5, 6, 7.5, 10, '8', null]) {
        await expectRejected(
          saved({ ...valid, manualLoserScore }),
          `2Rのダウンなしで手動点が${JSON.stringify(manualLoserScore)}`
        );
      }
    });

    test('勝者が不正な下書きと壊れたJSONを上書きしない', async () => {
      mockScorecard();
      for (const winner of ['green', '', null]) {
        await expectRejected(saved({ ...valid, winner }), `2Rの勝者が${JSON.stringify(winner)}`);
      }
      await expectRejected('{"rounds":', 'JSONが途中で切れている');
    });
  });

  test('上限は項目ごとに適用し、編集のキャンセル・Escape・採点の取り消しができる', async () => {
    mockScorecard();
    renderRoutes(scorecardUrl);

    const rowButton = await screen.findByRole('button', { name: '1Rを採点' });
    fireEvent.click(rowButton);
    const firstDialog = within(screen.getByRole('dialog'));
    const plus = firstDialog.getByRole('button', { name: /赤コーナー.*の減点を増やす/ });
    for (let count = 0; count < 3; count += 1) fireEvent.click(plus);
    expect(plus).toBeDisabled();
    expect(firstDialog.getByRole('button', { name: /赤コーナー.*のダウンを増やす/ })).toBeEnabled();
    expect(firstDialog.getByRole('button', { name: /青コーナー.*の減点を増やす/ })).toBeEnabled();
    fireEvent.click(firstDialog.getByRole('button', { name: /赤コーナー.*を勝者に選ぶ/ }));
    fireEvent.click(firstDialog.getByRole('button', { name: '採点を反映' }));
    expect(await screen.findByText('赤の合計点 7')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '2Rを採点' }));
    expect(screen.getByRole('button', { name: /赤コーナー.*の減点を増やす/ })).toBeEnabled();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.getByRole('button', { name: '2Rを採点' })).toHaveFocus();

    fireEvent.click(rowButton);
    const secondDialog = within(screen.getByRole('dialog'));
    expect(secondDialog.getByRole('button', { name: /赤コーナー.*を勝者に選ぶ/ })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(secondDialog.getByRole('button', { name: /赤コーナー.*の減点を増やす/ })).toBeDisabled();
    const minus = secondDialog.getByRole('button', { name: /赤コーナー.*の減点を減らす/ });
    for (let count = 0; count < 3; count += 1) fireEvent.click(minus);
    expect(minus).toBeDisabled();
    expect(secondDialog.getByRole('group', { name: '最終点' })).toHaveTextContent('赤 10');
    fireEvent.click(secondDialog.getByRole('button', { name: 'キャンセル' }));
    expect(screen.getByText('赤の合計点 7')).toBeInTheDocument();

    fireEvent.click(rowButton);
    fireEvent.click(screen.getByRole('button', { name: '採点を取り消す' }));
    expect(await screen.findByText('赤の合計点なし')).toBeInTheDocument();
    expect(rowButton).toHaveFocus();
  });

  test('受付終了後には点数表を表示し、採点モーダルを開く操作は表示しない', async () => {
    const { loadMatch } = mockScorecard();
    const openPage = renderRoutes(scorecardUrl);
    await scoreRed();
    openPage.unmount();
    loadMatch.mockResolvedValue({
      data: { data: match, scorecard: { ...scorecard, serverNow: scorecard.closesAt } },
    });
    renderRoutes(scorecardUrl);

    const table = await screen.findByRole('table', { name: 'ラウンド採点表' });
    expect(screen.getByText('赤の合計点 10')).toBeInTheDocument();
    expect(within(table).getByRole('rowheader', { name: '1R' })).toBeVisible();
    expect(within(table).queryByRole('button')).not.toBeInTheDocument();
  });

  test('認証の取得エラー時はゲストの情報があっても下書きの保存先を決めない', async () => {
    vi.spyOn(Axios, 'get').mockImplementation(async (url) => {
      if (url === API_PATH.USER) throw new Error('network failure');
      return { data: { data: match, scorecard } };
    });
    const client = createQueryClient();
    client.setQueryData([QUERY_KEY.GUEST], true);
    renderRoutes(scorecardUrl, client);

    expect(await screen.findByText('採点の保存先を確認できませんでした。')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '1Rを採点' })).not.toBeInTheDocument();
  });

  test('再確認が終わるまでキャッシュに残った別アカウントの採点を表示しない', async () => {
    const { get } = mockScorecard();
    const client = createGuestClient();
    get.mockImplementation(async (url) => {
      if (url === API_PATH.USER)
        return {
          data: { data: { id: '4e099188-bf47-4a69-8245-89a31ced6031', name: '最初の利用者' } },
        };
      if (url === API_PATH.GUEST) return { data: false };
      return { data: { data: match, scorecard } };
    });
    const oldPage = renderRoutes(scorecardUrl, client);
    await scoreRed();
    oldPage.unmount();

    let verifyOwner: () => void = () => {};
    const pending = new Promise<void>((resolve) => {
      verifyOwner = resolve;
    });
    get.mockImplementation(async (url) => {
      if (url === API_PATH.USER) {
        await pending;
        return {
          data: { data: { id: '4e099188-bf47-4a69-8245-89a31ced6032', name: '次の利用者' } },
        };
      }
      if (url === API_PATH.GUEST) return { data: false };
      return { data: { data: match, scorecard } };
    });
    renderRoutes(scorecardUrl, client);

    expect(await screen.findByText('採点の保存先を確認しています…')).toBeInTheDocument();
    expect(screen.queryByText('赤の合計点 10')).not.toBeInTheDocument();
    verifyOwner();
    expect(await screen.findByRole('button', { name: '1Rを採点' })).toBeInTheDocument();
    expect(screen.getByText('赤の合計点なし')).toBeInTheDocument();
  });

  test('タブ復帰時の保存先の再確認中も案内を表示し、採点操作は止める', async () => {
    const { get, loadMatch } = mockScorecard();
    renderRoutes(scorecardUrl);
    const roundButton = { name: '1Rを採点' };
    const hint = 'ラウンド行を押して採点';
    const scoringButton = await screen.findByRole('button', roundButton);
    expect(scoringButton).toBeEnabled();

    let finishSessionCheck: () => void = () => {};
    const pendingSessionCheck = new Promise<void>((resolve) => {
      finishSessionCheck = resolve;
    });
    get.mockImplementation(async (url) => {
      if (url === API_PATH.USER) {
        await pendingSessionCheck;
        return { data: { data: null } };
      }
      if (url === API_PATH.GUEST) return { data: true };
      return loadMatch();
    });

    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });

    await waitFor(() => {
      expect(scoringButton).toBeDisabled();
    });
    expect(scoringButton).toBeVisible();
    expect(within(scoringButton).getByText('›')).toBeVisible();
    expect(screen.getByText(hint)).toBeVisible();
    fireEvent.click(scoringButton);
    const scoringRow = screen.getByRole('row', { name: /\b1R\b/ });
    fireEvent.click(scoringRow);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    finishSessionCheck();
    await waitFor(() => expect(scoringButton).toBeEnabled());
    expect(screen.getByText(hint)).toBeVisible();
    fireEvent.click(scoringRow);
    expect(screen.getByRole('dialog')).toBeVisible();
  });

  test('ページ移動と再読み込み後に採点を復元し、取り消しも保存する', async () => {
    mockScorecard();
    const page = renderRoutes(detailUrl);
    fireEvent.click(await screen.findByRole('link', { name: '試合を採点する' }));
    await scoreRed();
    fireEvent.click(screen.getByRole('link', { name: '試合詳細に戻る' }));
    fireEvent.click(await screen.findByRole('link', { name: '試合を採点する' }));
    expect(await screen.findByText('赤の合計点 10')).toBeInTheDocument();

    page.unmount();
    const reloaded = renderRoutes(scorecardUrl);
    expect(await screen.findByText('赤の合計点 10')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '1Rを採点' }));
    fireEvent.click(screen.getByRole('button', { name: '採点を取り消す' }));
    expect(await screen.findByText('赤の合計点なし')).toBeInTheDocument();

    reloaded.unmount();
    renderRoutes(scorecardUrl);
    expect(await screen.findByText('赤の合計点なし')).toBeInTheDocument();
  });

  test('ゲストと同名のアカウントを含む各ログインユーザーの下書きを分ける', async () => {
    mockScorecard();
    const client = createGuestClient();
    renderRoutes(scorecardUrl, client);
    await scoreRed();

    act(() =>
      client.setQueryData([QUERY_KEY.AUTH], {
        id: '4e099188-bf47-4a69-8245-89a31ced6031',
        name: '同じ表示名',
      })
    );
    expect(await screen.findByText('赤の合計点なし')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '1Rを採点' }));
    fireEvent.click(screen.getByRole('button', { name: /青コーナー.*を勝者に選ぶ/ }));
    fireEvent.click(screen.getByRole('button', { name: '採点を反映' }));
    expect(await screen.findByText('青の合計点 10')).toBeInTheDocument();

    act(() =>
      client.setQueryData([QUERY_KEY.AUTH], {
        id: '4e099188-bf47-4a69-8245-89a31ced6032',
        name: '同じ表示名',
      })
    );
    expect(await screen.findByText('赤の合計点なし')).toBeInTheDocument();
    act(() =>
      client.setQueryData([QUERY_KEY.AUTH], {
        id: '4e099188-bf47-4a69-8245-89a31ced6031',
        name: '同じ表示名',
      })
    );
    expect(await screen.findByText('青の合計点 10')).toBeInTheDocument();
    act(() => client.setQueryData([QUERY_KEY.AUTH], null));
    expect(await screen.findByText('赤の合計点 10')).toBeInTheDocument();
  });

  test('書き込み失敗時は入力をモーダルに残し、再度確定できる', async () => {
    mockScorecard();
    renderRoutes(scorecardUrl);
    fireEvent.click(await screen.findByRole('button', { name: '1Rを採点' }));
    const winner = screen.getByRole('button', { name: /赤コーナー.*を勝者に選ぶ/ });
    const confirm = screen.getByRole('button', { name: '採点を反映' });
    fireEvent.click(winner);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });
    fireEvent.click(confirm);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'ブラウザに採点を保存できませんでした'
    );
    expect(winner).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('赤の合計点なし')).toBeInTheDocument();

    fireEvent.click(confirm);
    expect(await screen.findByText('赤の合計点 10')).toBeInTheDocument();
  });

  test('別タブの更新を上書きせず、読み直すと新しい採点に切り替わる', async () => {
    mockScorecard();
    renderRoutes(scorecardUrl);
    await scoreRed();
    const key = localStorage.key(0)!;
    fireEvent.click(screen.getByRole('button', { name: '2Rを採点' }));
    fireEvent.click(screen.getByRole('button', { name: /赤コーナー.*を勝者に選ぶ/ }));
    const cornerCounts = { knockdowns: 0, deductions: 0 };
    const otherTabDraft = JSON.stringify({
      rounds: { 1: { winner: 'blue', red: cornerCounts, blue: cornerCounts } },
    });
    localStorage.setItem(key, otherTabDraft);

    // 別タブのストレージイベントがまだ届いていなくても書き込み直前の比較で保護する。
    fireEvent.click(screen.getByRole('button', { name: '採点を反映' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('別のタブで採点が更新されました');
    expect(localStorage.getItem(key)).toBe(otherTabDraft);
    fireEvent.click(screen.getByRole('button', { name: 'キャンセル' }));
    fireEvent.click(screen.getByRole('button', { name: 'ブラウザから採点を読み直す' }));
    expect(screen.getByText('青の合計点 10')).toBeInTheDocument();
  });

  test('11Rまで採点した12R戦のKOを未採点のまま保存し、再開時は点数を保持する', async () => {
    const { loadMatch } = mockScorecard({
      data: match,
      scorecard: { ...scorecard, scheduledRounds: 12 },
    });
    seedRounds(Array.from({ length: 11 }, (_, index) => index + 1));
    const page = renderRoutes(scorecardUrl);

    const dialog = await openFinish();
    expect(dialog.getByRole('heading', { name: '12R決着' })).toBeVisible();
    chooseRedKO(dialog);
    fireEvent.click(dialog.getByRole('button', { name: '保存' }));
    expect(await screen.findByText('自分の記録：12R 赤 KO')).toBeVisible();
    expect(screen.queryByRole('button', { name: '12Rを採点' })).not.toBeInTheDocument();
    expect(screen.getByText('赤の合計点 110')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '3Rを採点' }));
    fireEvent.click(screen.getByRole('button', { name: '採点を取り消す' }));
    expect(await screen.findByText('赤の合計点 100')).toBeInTheDocument();
    expect(screen.getByText('自分の記録：12R 赤 KO')).toBeVisible();
    page.unmount();

    loadMatch.mockResolvedValue({
      data: {
        data: { ...match, result: { result: 'blue', detail: 'ko', round: '9' } },
        scorecard: { ...scorecard, scheduledRounds: 12 },
      },
    });
    const reopened = renderRoutes(scorecardUrl);
    expect(await screen.findByText('自分の記録：12R 赤 KO')).toBeVisible();
    expect(screen.getByRole('heading', { name: '公式結果' })).toBeVisible();
    fireEvent.click(await screen.findByRole('button', { name: '採点を再開' }));
    expect(await screen.findByRole('button', { name: '12Rを採点' })).toBeVisible();
    expect(screen.getByText('赤の合計点 100')).toBeInTheDocument();
    expect(screen.queryByText(/自分の記録/)).not.toBeInTheDocument();
    reopened.unmount();

    renderRoutes(scorecardUrl);
    expect(await screen.findByText('赤の合計点 100')).toBeInTheDocument();
    expect(screen.queryByText(/自分の記録/)).not.toBeInTheDocument();
  });

  test('採点0件の1R KOを期限後も閲覧できる', async () => {
    const { loadMatch } = mockScorecard();
    const page = renderRoutes(scorecardUrl);
    const dialog = await openFinish();
    expect(dialog.getByRole('heading', { name: '1R決着' })).toBeVisible();
    chooseRedKO(dialog);
    fireEvent.click(dialog.getByRole('button', { name: '保存' }));
    expect(await screen.findByText('自分の記録：1R 赤 KO')).toBeVisible();
    expect(screen.queryByRole('rowheader', { name: '2R' })).not.toBeInTheDocument();
    page.unmount();

    loadMatch.mockResolvedValue({
      data: { data: match, scorecard: { ...scorecard, serverNow: scorecard.closesAt } },
    });
    renderRoutes(scorecardUrl);
    expect(await screen.findByText('自分の記録：1R 赤 KO')).toBeVisible();
    expect(screen.queryByRole('button', { name: '採点を再開' })).not.toBeInTheDocument();
    expect(screen.getByText('赤の合計点なし')).toBeInTheDocument();
  });

  test('最終ラウンドを採点していても途中に抜けがあれば該当行を案内する', async () => {
    mockScorecard();
    seedRounds([1, 3, 5, 6, 7, 8]);
    renderRoutes(scorecardUrl);
    const dialog = await openFinish();

    expect(dialog.getByText('2R、4Rが未採点です。')).toBeVisible();
    expect(dialog.queryByRole('button', { name: '保存' })).not.toBeInTheDocument();
    fireEvent.click(dialog.getByRole('button', { name: '採点表に戻る' }));
    expect(screen.getByRole('button', { name: 'ここまでで終了' })).toHaveFocus();
  });

  test('表示対象外の採点を候補から除き、候補が確定できなくなれば保存を止める', async () => {
    mockScorecard({ data: match, scorecard: { ...scorecard, scheduledRounds: 8 } });
    seedRounds([1, 2, 3, 4, 5, 6, 7, 9]);
    const client = createGuestClient();
    renderRoutes(scorecardUrl, client);
    const dialog = await openFinish();
    expect(dialog.getByRole('heading', { name: '8R決着' })).toBeVisible();
    chooseRedKO(dialog);
    act(() =>
      client.setQueryData([QUERY_KEY.MATCH_SINGLE, { id: match.id }], {
        match,
        scorecard: { ...scorecard, scheduledRounds: 6, receivedAt: performance.now() },
      })
    );
    expect(await dialog.findByText(/現在の採点内容では決着を記録できません/)).toBeVisible();
    expect(dialog.queryByRole('button', { name: '保存' })).not.toBeInTheDocument();
    fireEvent.click(dialog.getByRole('button', { name: '採点表に戻る' }));
    expect(screen.queryByRole('button', { name: 'ここまでで終了' })).not.toBeInTheDocument();
  });

  test('理由に応じて勝者なしと引き分けを扱い、保存失敗時に入力を残す', async () => {
    mockScorecard();
    renderRoutes(scorecardUrl);
    const dialog = await openFinish();
    fireEvent.click(dialog.getByRole('button', { name: '負傷判定' }));
    fireEvent.click(dialog.getByRole('button', { name: '引き分け' }));
    expect(dialog.getByRole('button', { name: '保存' })).toBeEnabled();
    fireEvent.click(dialog.getByRole('button', { name: 'TKO' }));
    expect(dialog.getByRole('button', { name: '保存' })).toBeDisabled();
    fireEvent.click(dialog.getByRole('button', { name: 'ノーコンテスト' }));
    expect(dialog.getByText('勝者なし')).toBeVisible();

    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });
    fireEvent.click(dialog.getByRole('button', { name: '保存' }));
    expect(await dialog.findByRole('alert')).toHaveTextContent(
      'ブラウザに採点を保存できませんでした'
    );
    expect(dialog.getByRole('button', { name: 'ノーコンテスト' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    fireEvent.click(dialog.getByRole('button', { name: '保存' }));
    expect(await screen.findByText('自分の記録：1R 勝者なし ノーコンテスト')).toBeVisible();
    expect(screen.getByRole('button', { name: '1Rを採点' })).toBeVisible();
  });

  test('決着候補が変更された場合は、新しいラウンドを確認してから保存する', () => {
    const onSave = vi.fn();
    const onReview = vi.fn();
    const props = {
      reviewedRound: 8,
      candidateRound: 8,
      gaps: [],
      names: { red: match.redBoxer.name, blue: match.blueBoxer.name },
      opener: document.createElement('button'),
      fallbackFocus: { current: null },
      canEdit: true,
      canSave: true,
      isSaving: false,
      onClose: vi.fn(),
      onReview,
      onSave,
    };
    const modal = render(<FinishScorecardDialog {...props} />);
    const dialog = within(screen.getByRole('dialog'));
    chooseRedKO(dialog);

    modal.rerender(<FinishScorecardDialog {...props} candidateRound={9} />);
    expect(dialog.getByRole('heading', { name: '9R決着' })).toBeVisible();
    expect(dialog.getByRole('button', { name: '保存' })).toBeDisabled();
    fireEvent.click(dialog.getByRole('button', { name: '9R決着を確認' }));
    expect(onReview).toHaveBeenCalledWith(9);
    expect(onSave).not.toHaveBeenCalled();

    modal.rerender(<FinishScorecardDialog {...props} candidateRound={9} reviewedRound={9} />);
    fireEvent.click(dialog.getByRole('button', { name: '保存' }));
    expect(onSave).toHaveBeenCalledWith({ round: 9, reason: 'ko', result: 'red' });
  });
});
