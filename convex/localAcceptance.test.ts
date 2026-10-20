import { assertLocalAcceptance } from './localAcceptance';
test.each([{}, {TTOWN_ENV:'production',TTOWN_LOCAL_PET_QA:'true',TTOWN_LOCAL_LLM_EVALUATION:'true'}, {TTOWN_ENV:'development',TTOWN_LOCAL_PET_QA:'true'}])('local fixture controls fail closed: %j', env=>{
  expect(()=>assertLocalAcceptance(env)).toThrow('Disposable local');
});
test('only explicitly enabled disposable development QA may use fixture controls',()=>{
 expect(()=>assertLocalAcceptance({TTOWN_ENV:'development',TTOWN_LOCAL_PET_QA:'true',TTOWN_LOCAL_LLM_EVALUATION:'true'})).not.toThrow();
});
