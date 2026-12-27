package com.ms.api.modules.greeting.infrastructure.client

import com.ms.api.iam.user.User
import com.ms.api.modules.greeting.domain.spi.AudienceClient
import org.springframework.stereotype.Component

@Component
class GuestAudienceClient : AudienceClient {

    override fun defaultName(): String = User.GUEST.name
}
