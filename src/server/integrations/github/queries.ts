/** GraphQL documents for GitHub Projects v2. The owner kind (organization/user) is spliced in, since the root field differs. */

const ownerField = (ownerType: 'org' | 'user') => (ownerType === 'org' ? 'organization' : 'user');

export const projectMetaQuery = (ownerType: 'org' | 'user') => `
query($owner: String!, $number: Int!) {
  owner: ${ownerField(ownerType)}(login: $owner) {
    projectV2(number: $number) {
      id
      title
      fields(first: 50) {
        nodes {
          __typename
          ... on ProjectV2Field { id name dataType }
          ... on ProjectV2SingleSelectField { id name dataType options { id name color } }
          ... on ProjectV2IterationField { id name dataType configuration { iterations { id title startDate duration } completedIterations { id title startDate duration } } }
        }
      }
    }
  }
}`;

const CONTENT = `
content {
  __typename
  ... on Issue {
    id number title url state updatedAt
    milestone { title }
    repository { nameWithOwner }
    labels(first: 10) { nodes { name color } }
    assignees(first: 10) { nodes { login avatarUrl } }
    closedByPullRequestsReferences(first: 5) { nodes { number url state title } }
  }
  ... on PullRequest {
    id number title url state updatedAt
    repository { nameWithOwner }
    labels(first: 10) { nodes { name color } }
    assignees(first: 10) { nodes { login avatarUrl } }
  }
  ... on DraftIssue {
    id title updatedAt
    assignees(first: 10) { nodes { login avatarUrl } }
  }
}`;

const FIELD_VALUES = `
isArchived
fieldValues(first: 30) {
  nodes {
    __typename
    ... on ProjectV2ItemFieldSingleSelectValue { optionId name field { ... on ProjectV2FieldCommon { id name } } }
    ... on ProjectV2ItemFieldIterationValue { iterationId title field { ... on ProjectV2FieldCommon { id name } } }
    ... on ProjectV2ItemFieldTextValue { text field { ... on ProjectV2FieldCommon { id name } } }
    ... on ProjectV2ItemFieldNumberValue { number field { ... on ProjectV2FieldCommon { id name } } }
    ... on ProjectV2ItemFieldDateValue { date field { ... on ProjectV2FieldCommon { id name } } }
  }
}`;

export const itemsPageQuery = (ownerType: 'org' | 'user') => `
query($owner: String!, $number: Int!, $after: String, $query: String) {
  viewer { login avatarUrl }
  owner: ${ownerField(ownerType)}(login: $owner) {
    projectV2(number: $number) {
      items(first: 100, after: $after, query: $query) {
        pageInfo { hasNextPage endCursor }
        nodes { id updatedAt ${FIELD_VALUES} ${CONTENT} }
      }
    }
  }
}`;

export const itemDetailQuery = `
query($id: ID!) {
  node(id: $id) {
    ... on ProjectV2Item {
      id updatedAt ${FIELD_VALUES} ${CONTENT}
      body: content {
        ... on Issue {
          body
          comments(last: 30) { nodes { id author { login } body createdAt viewerCanUpdate viewerCanDelete } }
          parent { id number title url }
          subIssues(first: 50) { nodes { id number title state url repository { nameWithOwner } } }
        }
        ... on PullRequest { body comments(last: 30) { nodes { id author { login } body createdAt viewerCanUpdate viewerCanDelete } } }
        ... on DraftIssue { body }
      }
    }
  }
}`;

export const viewerQuery = `query { viewer { id login avatarUrl } }`;

export const addAssigneeMutation = `
mutation($assignable: ID!, $user: ID!) {
  addAssigneesToAssignable(input: { assignableId: $assignable, assigneeIds: [$user] }) { clientMutationId }
}`;

export const removeAssigneeMutation = `
mutation($assignable: ID!, $user: ID!) {
  removeAssigneesFromAssignable(input: { assignableId: $assignable, assigneeIds: [$user] }) { clientMutationId }
}`;

// ---------- board editing (Projects v2 + issues) ----------

export const userIdQuery = `query($login: String!) { user(login: $login) { id login avatarUrl } }`;

export const repoMetaQuery = `
query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) {
    id nameWithOwner
    labels(first: 100, orderBy: { field: NAME, direction: ASC }) { nodes { id name color } }
    milestones(first: 50, states: OPEN, orderBy: { field: DUE_DATE, direction: ASC }) { nodes { id title dueOn } }
    assignableUsers(first: 100) { nodes { id login avatarUrl } }
  }
}`;

/** An issue or PR (or anything) by URL: its node id and type. */
export const resourceQuery = `query($url: URI!) { resource(url: $url) { __typename ... on Issue { id } ... on PullRequest { id } } }`;

export const addDraftMutation = `
mutation($project: ID!, $title: String!, $body: String, $assignees: [ID!]) {
  addProjectV2DraftIssue(input: { projectId: $project, title: $title, body: $body, assigneeIds: $assignees }) { projectItem { id } }
}`;

export const createIssueMutation = `
mutation($repo: ID!, $title: String!, $body: String, $assignees: [ID!], $labels: [ID!], $milestone: ID) {
  createIssue(input: { repositoryId: $repo, title: $title, body: $body, assigneeIds: $assignees, labelIds: $labels, milestoneId: $milestone }) { issue { id number url } }
}`;

export const addItemMutation = `
mutation($project: ID!, $content: ID!) {
  addProjectV2ItemById(input: { projectId: $project, contentId: $content }) { item { id } }
}`;

export const updateDraftMutation = `
mutation($draft: ID!, $title: String, $body: String) {
  updateProjectV2DraftIssue(input: { draftIssueId: $draft, title: $title, body: $body }) { draftIssue { id } }
}`;

export const updateIssueMutation = `
mutation($id: ID!, $title: String, $body: String, $milestone: ID, $state: IssueState) {
  updateIssue(input: { id: $id, title: $title, body: $body, milestoneId: $milestone, state: $state }) { issue { id } }
}`;

export const updatePullRequestMutation = `
mutation($id: ID!, $title: String, $body: String, $state: PullRequestUpdateState) {
  updatePullRequest(input: { pullRequestId: $id, title: $title, body: $body, state: $state }) { pullRequest { id } }
}`;

export const setFieldMutation = `
mutation($project: ID!, $item: ID!, $field: ID!, $value: ProjectV2FieldValue!) {
  updateProjectV2ItemFieldValue(input: { projectId: $project, itemId: $item, fieldId: $field, value: $value }) { projectV2Item { id } }
}`;

export const clearFieldMutation = `
mutation($project: ID!, $item: ID!, $field: ID!) {
  clearProjectV2ItemFieldValue(input: { projectId: $project, itemId: $item, fieldId: $field }) { projectV2Item { id } }
}`;

export const positionMutation = `
mutation($project: ID!, $item: ID!, $after: ID) {
  updateProjectV2ItemPosition(input: { projectId: $project, itemId: $item, afterId: $after }) { clientMutationId }
}`;

export const addAssigneesMutation = `
mutation($assignable: ID!, $users: [ID!]!) {
  addAssigneesToAssignable(input: { assignableId: $assignable, assigneeIds: $users }) { clientMutationId }
}`;

export const removeAssigneesMutation = `
mutation($assignable: ID!, $users: [ID!]!) {
  removeAssigneesFromAssignable(input: { assignableId: $assignable, assigneeIds: $users }) { clientMutationId }
}`;

export const addLabelsMutation = `
mutation($labelable: ID!, $labels: [ID!]!) {
  addLabelsToLabelable(input: { labelableId: $labelable, labelIds: $labels }) { clientMutationId }
}`;

export const removeLabelsMutation = `
mutation($labelable: ID!, $labels: [ID!]!) {
  removeLabelsFromLabelable(input: { labelableId: $labelable, labelIds: $labels }) { clientMutationId }
}`;

export const createLabelMutation = `
mutation($repo: ID!, $name: String!, $color: String!) {
  createLabel(input: { repositoryId: $repo, name: $name, color: $color }) { label { id name color } }
}`;

export const addCommentMutation = `
mutation($subject: ID!, $body: String!) {
  addComment(input: { subjectId: $subject, body: $body }) { commentEdge { node { id } } }
}`;

export const updateCommentMutation = `
mutation($id: ID!, $body: String!) {
  updateIssueComment(input: { id: $id, body: $body }) { issueComment { id } }
}`;

export const deleteCommentMutation = `
mutation($id: ID!) { deleteIssueComment(input: { id: $id }) { clientMutationId } }`;

export const convertDraftMutation = `
mutation($item: ID!, $repo: ID!) {
  convertProjectV2DraftIssueItemToIssue(input: { itemId: $item, repositoryId: $repo }) { item { id } }
}`;

export const archiveItemMutation = `
mutation($project: ID!, $item: ID!) { archiveProjectV2Item(input: { projectId: $project, itemId: $item }) { item { id } } }`;

export const unarchiveItemMutation = `
mutation($project: ID!, $item: ID!) { unarchiveProjectV2Item(input: { projectId: $project, itemId: $item }) { item { id } } }`;

export const removeItemMutation = `
mutation($project: ID!, $item: ID!) { deleteProjectV2Item(input: { projectId: $project, itemId: $item }) { deletedItemId } }`;

export const deleteIssueMutation = `
mutation($id: ID!) { deleteIssue(input: { issueId: $id }) { clientMutationId } }`;

export const addSubIssueMutation = `
mutation($parent: ID!, $child: ID!) { addSubIssue(input: { issueId: $parent, subIssueId: $child }) { issue { id } } }`;

export const removeSubIssueMutation = `
mutation($parent: ID!, $child: ID!) { removeSubIssue(input: { issueId: $parent, subIssueId: $child }) { issue { id } } }`;
