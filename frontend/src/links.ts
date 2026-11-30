const link = (path: string) => `${window.location.origin}/#/${path}`

export const setupUrl = (code: string) => link(`setup/${code}`)
export const inviteUrl = (code: string) => link(`join/${code}`)
export const availabilityUrl = (code: string) => link(`availability/${code}`)
export const registrationUrl = (code: string) => link(`register/${code}`)
